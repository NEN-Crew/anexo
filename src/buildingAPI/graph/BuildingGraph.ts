/**
 * The internal data structure that turns a list of room, door, and
 * window specifications into a merged corner-and-edge graph with
 * openings placed on edges.
 *
 * `BuildingGraph` is constructed inside `Building.build()` and lives for
 * the duration of that call. It is not part of the public API, but it
 * is the single source of truth for geometry during the build.
 *
 * Lifecycle (one method per step from the API documentation):
 *
 *   1. `populate(roomSpecs)` performs steps 1, 2, and 3 from the doc:
 *      resolves room centers, builds the corner-and-edge graph, and
 *      merges overlapping edges.
 *
 *   2. `placeOpenings(doorSpecs, windowSpecs)` performs step 4: resolves
 *      each opening spec to an edge and records the opening on it.
 *
 *   3. The mesh generator reads the resulting state via the read-only
 *      accessors at the bottom of this class.
 *
 * Design notes:
 *
 *   - **Deduplicating corner insert.** `addCorner(x, z)` returns the id
 *     of an existing corner at that position if one is already present,
 *     instead of creating a duplicate. This eliminates the need for a
 *     separate "welding" pass that an incremental design would require.
 *
 *   - **Wall-to-edges lookup.** A bookkept map records which edges
 *     correspond to each `(room, side)`. The map is updated as edges
 *     are split or merged, so step 4 can resolve a wall reference in
 *     O(1) instead of scanning the whole graph by geometry.
 *
 *   - **Float comparison.** Positions and lengths use a small epsilon
 *     for equality. Corner deduplication, edge-overlap detection, and
 *     opening-fits-on-edge checks all go through `nearlyEqual` /
 *     `nearlyZero`. The epsilon is chosen so realistic room dimensions
 *     never produce false positives.
 */

import { WALL_HEIGHT } from '@/constants';

import {
  AmbiguousWallError,
  BuildingError,
  IncompatibleWallsError,
  InvalidPlacementError,
  OverlappingRoomsError,
} from '../errors';
import {
  DEFAULT_DOOR_HEIGHT,
  DEFAULT_DOOR_WIDTH,
  DEFAULT_WINDOW_BOTTOM,
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_WIDTH,
  WALL_THICKNESS,
} from '../constants';
import type {
  AlignDirection,
  Corner,
  DoorSpec,
  Edge,
  EdgeGeometry,
  RoomSpec,
  WallSide,
  WindowSpec,
} from '../types';
import type { Room } from '../entities/Room';
import type { Wall } from '../entities/Wall';

const EPS = 1e-6;
const nearlyEqual = (a: number, b: number) => Math.abs(a - b) < EPS;

interface RoomCenter {
  x: number;
  z: number;
}

/** Identifies a wall position across the graph, room object plus side. */
interface WallKey {
  roomName: string;
  side: WallSide;
}

const wallKeyOf = (wall: Wall): WallKey => ({
  roomName: wall.room.name,
  side: wall.side,
});

const wallKeyToString = (key: WallKey): string => `${key.roomName}.${key.side}`;

export class BuildingGraph {
  private nextCornerId = 1;
  private nextEdgeId = 1;
  private readonly corners = new Map<number, Corner>();
  private readonly edges = new Map<number, Edge>();

  /** Resolved (centerX, centerZ) per room name. Filled in step 1. */
  private readonly roomCenters = new Map<string, RoomCenter>();

  /**
   * `(roomName, side)` -> set of edge ids currently representing that
   * wall. A single wall maps to exactly one edge initially; merging may
   * map it to several. The reverse map (`edgeId -> WallKey[]`) is kept
   * in sync.
   */
  private readonly wallToEdges = new Map<string, Set<number>>();
  private readonly edgeToWalls = new Map<number, WallKey[]>();

  /** Spawn point in the local frame of the spawn room (defaults to origin). */
  private spawnOffset: { x: number; z: number } = { x: 0, z: 0 };

  // ==========================================================================
  // Steps 1-3: populate
  // ==========================================================================

  /**
   * Steps 1, 2, and 3 from the API documentation.
   *
   *   1. Walk the room specs in declaration order. For each room,
   *      compute the world-space `(centerX, centerZ)` from `attach`,
   *      `align`, `offset`, `inside`, and (for the spawn room)
   *      `playerSpawn`.
   *   2. After every center is resolved, contribute four corners and
   *      four edges per room to the graph. Corners are deduplicated on
   *      insert.
   *   3. Walk every pair of edges that lie on the same line and overlap;
   *      split and merge them so no two edges occupy the same space.
   */
  populate(roomSpecs: readonly RoomSpec[]): void {
    this.resolveCenters(roomSpecs);
    this.checkRoomOverlaps(roomSpecs);
    this.buildEdges(roomSpecs);
    this.mergeOverlappingEdges();
  }

  // --------------------------------------------------------------------------
  // Step 1: resolve room centers
  // --------------------------------------------------------------------------

  private resolveCenters(roomSpecs: readonly RoomSpec[]): void {
    for (const spec of roomSpecs) {
      const { room, options } = spec;

      if (options.playerSpawn !== undefined) {
        // The spawn room sits at world origin. The optional
        // `playerSpawn: { x, z }` is recorded separately and used to
        // produce the final spawn point; it does not move the room.
        this.roomCenters.set(room.name, { x: 0, z: 0 });
        if (options.playerSpawn !== true) {
          this.spawnOffset = {
            x: options.playerSpawn.x,
            z: options.playerSpawn.z,
          };
        }
        continue;
      }

      // Validation in addRoom guarantees attach and align are present
      // when playerSpawn is not.
      const parentWall = options.attach!;
      const align = options.align!;
      const parentCenter = this.roomCenters.get(parentWall.room.name);
      if (parentCenter === undefined) {
        // This should be unreachable: validation in addRoom requires
        // the parent wall's room to belong to this building, and rooms
        // are processed in declaration order. Defend against it anyway
        // so a bug here surfaces clearly instead of silently producing
        // NaN coordinates.
        throw new BuildingError(
          `Internal error: parent room '${parentWall.room.name}' has no resolved center ` +
            `when placing '${room.name}'. This indicates a bug in BuildingGraph.populate.`,
        );
      }

      const center = computeAttachedCenter({
        room,
        parentRoom: parentWall.room,
        parentCenter,
        parentSide: parentWall.side,
        align,
        offset: options.offset ?? 0,
        // `inside` only changes the geometry when the inside-parent is
        // the same room as the attach-parent. When they differ
        // (e.g., `inside: hangar, attach: entrance.north`), `inside`
        // is purely a semantic declaration affecting the overlap
        // check and surface inheritance; it does not change where
        // the room sits relative to its attach-parent.
        flushWithParent:
          options.inside !== undefined &&
          options.inside.name === parentWall.room.name,
      });
      this.roomCenters.set(room.name, center);
    }
  }

  // --------------------------------------------------------------------------
  // Overlap check (still part of step 1 in the doc)
  // --------------------------------------------------------------------------

  private checkRoomOverlaps(roomSpecs: readonly RoomSpec[]): void {
    // Footprints that are explicitly nested via `inside` are allowed to
    // overlap. Anything else that overlaps is an error.
    const insideOf = new Map<string, string>();
    for (const spec of roomSpecs) {
      if (spec.options.inside !== undefined) {
        insideOf.set(spec.room.name, spec.options.inside.name);
      }
    }

    const isInsideOf = (a: string, b: string): boolean => {
      // Walk the inside-chain from `a` upward; return true if `b`
      // appears on the chain. Handles transitive inside relationships
      // (e.g., bathroom1 inside bathroomArea inside hangar).
      let cur: string | undefined = insideOf.get(a);
      while (cur !== undefined) {
        if (cur === b) return true;
        cur = insideOf.get(cur);
      }
      return false;
    };

    const footprints = roomSpecs.map((spec) => {
      const center = this.roomCenters.get(spec.room.name)!;
      const halfW = spec.room.width / 2;
      const halfD = spec.room.depth / 2;
      return {
        name: spec.room.name,
        minX: center.x - halfW,
        maxX: center.x + halfW,
        minZ: center.z - halfD,
        maxZ: center.z + halfD,
      };
    });

    for (let i = 0; i < footprints.length; i++) {
      for (let j = i + 1; j < footprints.length; j++) {
        const a = footprints[i];
        const b = footprints[j];
        const overlapX =
          a.minX < b.maxX - EPS && b.minX < a.maxX - EPS;
        const overlapZ =
          a.minZ < b.maxZ - EPS && b.minZ < a.maxZ - EPS;
        if (!overlapX || !overlapZ) continue;

        if (isInsideOf(a.name, b.name) || isInsideOf(b.name, a.name)) continue;

        throw new OverlappingRoomsError(a.name, b.name);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Step 2: contribute corners and edges per room
  // --------------------------------------------------------------------------

  private buildEdges(roomSpecs: readonly RoomSpec[]): void {
    for (const spec of roomSpecs) {
      const center = this.roomCenters.get(spec.room.name)!;

      // Corners sit at the centerline where walls meet. A room with
      // width W and centerX cx has its outer corners at
      //   cx ± (W/2 + WALL_THICKNESS/2)
      // so two adjacent rooms whose interior faces are flush share
      // corner positions exactly.
      const halfW = spec.room.width / 2 + WALL_THICKNESS / 2;
      const halfD = spec.room.depth / 2 + WALL_THICKNESS / 2;

      const swCorner = this.addCorner(center.x - halfW, center.z + halfD);
      const seCorner = this.addCorner(center.x + halfW, center.z + halfD);
      const neCorner = this.addCorner(center.x + halfW, center.z - halfD);
      const nwCorner = this.addCorner(center.x - halfW, center.z - halfD);

      // Each side gets one edge. The orientation of the corner pair
      // doesn't affect mesh geometry, but we keep a consistent
      // convention (west-to-east for horizontal walls, south-to-north
      // for vertical walls) so downstream code can rely on it.
      const northEdge = this.addEdge(nwCorner, neCorner);
      const eastEdge = this.addEdge(seCorner, neCorner);
      const southEdge = this.addEdge(swCorner, seCorner);
      const westEdge = this.addEdge(swCorner, nwCorner);

      this.bindWallToEdge({ roomName: spec.room.name, side: 'north' }, northEdge);
      this.bindWallToEdge({ roomName: spec.room.name, side: 'east' }, eastEdge);
      this.bindWallToEdge({ roomName: spec.room.name, side: 'south' }, southEdge);
      this.bindWallToEdge({ roomName: spec.room.name, side: 'west' }, westEdge);
    }
  }

  // --------------------------------------------------------------------------
  // Step 3: merge edges that occupy the same space
  // --------------------------------------------------------------------------

  private mergeOverlappingEdges(): void {
    // The naive approach: scan every pair of edges. For dozens of rooms
    // this is fine; for thousands a spatial index would be needed. The
    // API has no plans to scale that far (see the doc's "Open
    // questions" section).
    //
    // We restart the scan from scratch every time we modify the graph,
    // because splits and merges invalidate the edge id list. This is
    // O(n^3) worst case but n is small and the constant is tiny.
    let changed = true;
    let safety = 10000;
    while (changed && safety-- > 0) {
      changed = false;
      const edgeIds = Array.from(this.edges.keys());
      outer: for (let i = 0; i < edgeIds.length; i++) {
        const aId = edgeIds[i];
        if (!this.edges.has(aId)) continue;
        for (let j = i + 1; j < edgeIds.length; j++) {
          const bId = edgeIds[j];
          if (!this.edges.has(bId)) continue;
          if (this.tryReconcile(aId, bId)) {
            changed = true;
            break outer;
          }
        }
      }
    }
    if (safety <= 0) {
      // Defensive: should be unreachable for well-formed input.
      throw new BuildingError(
        'Internal error: edge merging failed to converge. This indicates a bug in BuildingGraph.mergeOverlappingEdges.',
      );
    }
  }

  /**
   * If edges `a` and `b` lie on the same line and overlap, split and/or
   * merge them so the result has no overlap. Returns true if anything
   * changed.
   *
   * Three cases handled:
   *   - Identical endpoints: merge into one edge.
   *   - One contains the other: split the larger at the smaller's
   *     endpoints, then merge the middle piece.
   *   - Partial overlap: split both at the overlap boundaries, then
   *     merge the overlapping portions.
   */
  private tryReconcile(aId: number, bId: number): boolean {
    const aGeom = this.geometryOf(aId);
    const bGeom = this.geometryOf(bId);

    // Different orientations or different fixed-axis values: no overlap.
    if (aGeom.axis !== bGeom.axis) return false;
    if (!nearlyEqual(aGeom.constant, bGeom.constant)) return false;

    // No overlap on the varying axis.
    const overlapMin = Math.max(aGeom.min, bGeom.min);
    const overlapMax = Math.min(aGeom.max, bGeom.max);
    if (overlapMax - overlapMin < EPS) return false;

    // Identical: simple merge.
    if (
      nearlyEqual(aGeom.min, bGeom.min) &&
      nearlyEqual(aGeom.max, bGeom.max)
    ) {
      this.mergeEdgeInto(bId, aId);
      return true;
    }

    // Split A at every B-endpoint that falls strictly inside A.
    const splitAt: number[] = [];
    if (bGeom.min > aGeom.min + EPS && bGeom.min < aGeom.max - EPS) {
      splitAt.push(bGeom.min);
    }
    if (bGeom.max > aGeom.min + EPS && bGeom.max < aGeom.max - EPS) {
      splitAt.push(bGeom.max);
    }
    if (splitAt.length > 0) {
      this.splitEdge(aId, splitAt);
      return true;
    }

    // Split B at every A-endpoint that falls strictly inside B.
    const splitB: number[] = [];
    if (aGeom.min > bGeom.min + EPS && aGeom.min < bGeom.max - EPS) {
      splitB.push(aGeom.min);
    }
    if (aGeom.max > bGeom.min + EPS && aGeom.max < bGeom.max - EPS) {
      splitB.push(aGeom.max);
    }
    if (splitB.length > 0) {
      this.splitEdge(bId, splitB);
      return true;
    }

    // Both endpoints already match somewhere; the identical-merge case
    // above should have caught a true match. If we get here, the
    // shared portion is degenerate (zero length) and we ignore it.
    return false;
  }

  // ==========================================================================
  // Step 4: place openings
  // ==========================================================================

  /**
   * Step 4 from the API documentation. Walk the door and window specs
   * in declaration order. Each spec's wall reference is resolved to a
   * single edge via `flush`/`offset` disambiguation if needed; the
   * opening is then computed in the edge's local frame and recorded.
   */
  placeOpenings(
    doorSpecs: readonly DoorSpec[],
    windowSpecs: readonly WindowSpec[],
  ): void {
    for (const spec of doorSpecs) {
      this.placeOpening({
        wallA: spec.wallA,
        wallB: spec.wallB,
        width: spec.options.width ?? DEFAULT_DOOR_WIDTH,
        height: spec.options.height ?? DEFAULT_DOOR_HEIGHT,
        bottom: 0,
        flush: spec.options.flush,
        offset: spec.options.offset,
        kind: 'door',
      });
    }
    for (const spec of windowSpecs) {
      this.placeOpening({
        wallA: spec.wallA,
        wallB: spec.wallB,
        width: spec.options.width ?? DEFAULT_WINDOW_WIDTH,
        height: spec.options.height ?? DEFAULT_WINDOW_HEIGHT,
        bottom: spec.options.bottom ?? DEFAULT_WINDOW_BOTTOM,
        flush: spec.options.flush,
        offset: spec.options.offset,
        kind: 'window',
      });
    }
  }

  private placeOpening(args: {
    wallA: Wall;
    wallB: Wall | undefined;
    width: number;
    height: number;
    bottom: number;
    flush: AlignDirection | undefined;
    offset: number | undefined;
    kind: 'door' | 'window';
  }): void {
    const aEdges = this.edgesForWall(args.wallA);
    if (aEdges.length === 0) {
      // Validation in addRoom prevents a wall from having zero edges,
      // unless populate failed silently. Defensive only.
      throw new BuildingError(
        `Internal error: wall ${wallKeyToString(wallKeyOf(args.wallA))} resolved to no edges.`,
      );
    }

    let candidates: number[];
    if (args.wallB === undefined) {
      candidates = aEdges;
    } else {
      const bEdges = new Set(this.edgesForWall(args.wallB));
      candidates = aEdges.filter((id) => bEdges.has(id));
      if (candidates.length === 0) {
        throw new IncompatibleWallsError(
          wallKeyToString(wallKeyOf(args.wallA)),
          wallKeyToString(wallKeyOf(args.wallB)),
        );
      }
    }

    const chosenEdgeId = this.pickEdge({
      wall: args.wallA,
      candidates,
      flush: args.flush,
      kind: args.kind,
    });

    const edge = this.edges.get(chosenEdgeId)!;
    const geom = this.geometryOf(chosenEdgeId);

    // Compute the opening's center along the edge in the edge's local
    // frame ("position" = distance from fromCorner to the opening's
    // center).
    let position: number;
    if (args.flush !== undefined) {
      position = this.computeFlushPosition({
        edgeId: chosenEdgeId,
        flush: args.flush,
        wall: args.wallA,
        openingWidth: args.width,
      });
    } else {
      position = geom.length / 2 + (args.offset ?? 0);
    }

    // Validate placement: opening must fit on the edge and not overlap
    // any opening already on it.
    const halfW = args.width / 2;
    if (position - halfW < -EPS) {
      throw new InvalidPlacementError(
        `${args.kind} on ${wallKeyToString(wallKeyOf(args.wallA))} extends past the start of the wall ` +
          `(would start at ${(position - halfW).toFixed(3)}m, wall starts at 0m).`,
      );
    }
    if (position + halfW > geom.length + EPS) {
      throw new InvalidPlacementError(
        `${args.kind} on ${wallKeyToString(wallKeyOf(args.wallA))} extends past the end of the wall ` +
          `(would end at ${(position + halfW).toFixed(3)}m, wall is ${geom.length.toFixed(3)}m long).`,
      );
    }
    if (args.bottom + args.height > WALL_HEIGHT + EPS) {
      throw new InvalidPlacementError(
        `${args.kind} on ${wallKeyToString(wallKeyOf(args.wallA))} extends past the top of the wall ` +
          `(top at ${(args.bottom + args.height).toFixed(3)}m, wall is ${WALL_HEIGHT}m tall).`,
      );
    }
    for (const existing of edge.openings) {
      const existingHalfW = existing.width / 2;
      const existingMin = existing.position - existingHalfW;
      const existingMax = existing.position + existingHalfW;
      const newMin = position - halfW;
      const newMax = position + halfW;
      // Two openings overlap horizontally only when both share the
      // same vertical band; for now we treat any horizontal overlap
      // as a conflict because doors and windows on the same wall at
      // different heights are uncommon and the rule is easier to
      // explain. Revisit if a real layout demands stacked openings.
      const horizOverlap = newMin < existingMax - EPS && existingMin < newMax - EPS;
      if (horizOverlap) {
        throw new InvalidPlacementError(
          `${args.kind} on ${wallKeyToString(wallKeyOf(args.wallA))} overlaps with an existing opening on the same wall.`,
        );
      }
    }

    edge.openings.push({
      position,
      width: args.width,
      height: args.height,
      bottom: args.bottom,
    });
    edge.openings.sort((a, b) => a.position - b.position);
  }

  /**
   * Choose a single edge from a list of candidates. If there is one,
   * use it. Otherwise use `flush` to disambiguate: the candidate whose
   * end matches the requested direction wins.
   */
  private pickEdge(args: {
    wall: Wall;
    candidates: number[];
    flush: AlignDirection | undefined;
    kind: 'door' | 'window';
  }): number {
    if (args.candidates.length === 1) return args.candidates[0];

    if (args.flush === undefined) {
      const descriptions = args.candidates.map((id) => {
        const geom = this.geometryOf(id);
        const others = (this.edgeToWalls.get(id) ?? []).filter(
          (w) => w.roomName !== args.wall.room.name || w.side !== args.wall.side,
        );
        const neighbor =
          others.length === 0
            ? 'exterior'
            : others.map(wallKeyToString).join(', ');
        return { length: geom.length, neighbor };
      });
      const lines = descriptions
        .map((d, i) => `  Edge ${i + 1}: ${d.length.toFixed(2)}m, neighbor: ${d.neighbor}`)
        .join('\n');
      throw new AmbiguousWallError(
        wallKeyToString(wallKeyOf(args.wall)),
        descriptions,
        `Cannot place ${args.kind} on ${wallKeyToString(wallKeyOf(args.wall))}: the wall has ` +
          `${args.candidates.length} edges and no disambiguation was provided.\n\n${lines}\n\n` +
          `Add 'flush' or 'offset' to choose.`,
      );
    }

    // Pick the candidate whose end in the flush direction is the
    // outermost. For example, with `flush: 'east'` on a north wall,
    // the candidate with the largest `max` x-coordinate wins.
    let best = args.candidates[0];
    let bestScore = scoreFlush(this.geometryOf(best), args.flush);
    for (let i = 1; i < args.candidates.length; i++) {
      const id = args.candidates[i];
      const score = scoreFlush(this.geometryOf(id), args.flush);
      if (score > bestScore) {
        best = id;
        bestScore = score;
      }
    }
    return best;
  }

  /**
   * Compute the opening's local position when `flush` is set: the
   * opening sits with one edge against the requested end of the wall.
   */
  private computeFlushPosition(args: {
    edgeId: number;
    flush: AlignDirection;
    wall: Wall;
    openingWidth: number;
  }): number {
    const geom = this.geometryOf(args.edgeId);
    // Determine whether `flush` requests the fromCorner end or the
    // toCorner end, based on the edge's orientation and the corner
    // positions.
    const fromCorner = this.corners.get(this.edges.get(args.edgeId)!.fromCorner)!;
    const toCorner = this.corners.get(this.edges.get(args.edgeId)!.toCorner)!;
    const flushAtFromCorner = endOfEdgeMatchesFlush(
      fromCorner,
      toCorner,
      args.flush,
    );
    const halfW = args.openingWidth / 2;
    return flushAtFromCorner ? halfW : geom.length - halfW;
  }

  // ==========================================================================
  // Primitive operations on the graph
  // ==========================================================================

  /**
   * Insert a corner at `(x, z)`. If a corner already exists at that
   * position (within `EPS`), return its existing id; otherwise create
   * a new one and return its id. This is the deduplicating insert that
   * eliminates the welding pass.
   */
  private addCorner(x: number, z: number): number {
    for (const corner of this.corners.values()) {
      if (nearlyEqual(corner.x, x) && nearlyEqual(corner.z, z)) {
        return corner.id;
      }
    }
    const id = this.nextCornerId++;
    this.corners.set(id, { id, x, z });
    return id;
  }

  /**
   * Create a new edge from corner `fromId` to corner `toId`. The edge
   * has no openings initially.
   */
  private addEdge(fromId: number, toId: number): number {
    const id = this.nextEdgeId++;
    this.edges.set(id, { id, fromCorner: fromId, toCorner: toId, openings: [] });
    this.edgeToWalls.set(id, []);
    return id;
  }

  /**
   * Bind a wall (room+side) to an edge. The wall's edge set gains the
   * edge id; the edge's wall list gains the wall key.
   */
  private bindWallToEdge(wallKey: WallKey, edgeId: number): void {
    const key = wallKeyToString(wallKey);
    let set = this.wallToEdges.get(key);
    if (set === undefined) {
      set = new Set();
      this.wallToEdges.set(key, set);
    }
    set.add(edgeId);

    const list = this.edgeToWalls.get(edgeId)!;
    if (!list.some((w) => w.roomName === wallKey.roomName && w.side === wallKey.side)) {
      list.push(wallKey);
    }
  }

  /**
   * Split edge `id` at every position in `splitAtValues` (in the
   * varying-axis world coordinates). The original edge id is removed;
   * the new edges inherit the original's wall associations.
   */
  private splitEdge(id: number, splitAtValues: number[]): void {
    const original = this.edges.get(id);
    if (original === undefined) {
      throw new BuildingError(
        `Internal error: splitEdge called on unknown edge ${id}.`,
      );
    }
    if (original.openings.length > 0) {
      // Splits only happen during step 3, before openings are placed.
      // Defensive only.
      throw new BuildingError(
        `Internal error: splitEdge called on edge ${id} which already has openings.`,
      );
    }
    const geom = this.geometryOf(id);
    // Order the split values along the from->to direction.
    const fromCorner = this.corners.get(original.fromCorner)!;
    const toCorner = this.corners.get(original.toCorner)!;
    const ascending = sortAlongFromTo(splitAtValues, fromCorner, toCorner, geom.axis);

    // Walk fromCorner -> splits -> toCorner, creating one edge per gap.
    const wallKeys = this.edgeToWalls.get(id) ?? [];
    const wallKeyStrings = wallKeys.map(wallKeyToString);

    // Remove the original from all bookkeeping before creating the
    // replacements.
    this.edges.delete(id);
    this.edgeToWalls.delete(id);
    for (const wks of wallKeyStrings) {
      const set = this.wallToEdges.get(wks);
      if (set !== undefined) set.delete(id);
    }

    let prevCornerId = original.fromCorner;
    for (const value of ascending) {
      const splitCornerId = makeCornerOnAxis(this, geom, value);
      const newEdgeId = this.addEdge(prevCornerId, splitCornerId);
      for (const wk of wallKeys) this.bindWallToEdge(wk, newEdgeId);
      prevCornerId = splitCornerId;
    }
    const finalEdgeId = this.addEdge(prevCornerId, original.toCorner);
    for (const wk of wallKeys) this.bindWallToEdge(wk, finalEdgeId);
  }

  /**
   * Merge edge `sourceId` into edge `targetId`. The source's wall
   * associations move onto the target. Both must have identical
   * geometry.
   */
  private mergeEdgeInto(sourceId: number, targetId: number): void {
    const source = this.edges.get(sourceId);
    const target = this.edges.get(targetId);
    if (source === undefined || target === undefined) {
      throw new BuildingError(
        `Internal error: mergeEdgeInto called on unknown edge ` +
          `(source ${sourceId}, target ${targetId}).`,
      );
    }
    if (source.openings.length > 0 || target.openings.length > 0) {
      // Merges only happen during step 3, before openings are placed.
      throw new BuildingError(
        `Internal error: mergeEdgeInto on an edge with openings already placed.`,
      );
    }
    const sourceWalls = this.edgeToWalls.get(sourceId) ?? [];
    for (const wk of sourceWalls) {
      const wks = wallKeyToString(wk);
      const set = this.wallToEdges.get(wks);
      if (set !== undefined) {
        set.delete(sourceId);
        set.add(targetId);
      }
      const list = this.edgeToWalls.get(targetId)!;
      if (!list.some((w) => w.roomName === wk.roomName && w.side === wk.side)) {
        list.push(wk);
      }
    }
    this.edgeToWalls.delete(sourceId);
    this.edges.delete(sourceId);
  }

  // ==========================================================================
  // Read-only accessors
  // ==========================================================================

  /** Read-only view of every edge in the graph. */
  getEdges(): readonly Edge[] {
    return Array.from(this.edges.values());
  }

  /** Look up a corner by id. */
  getCorner(id: number): Corner {
    const c = this.corners.get(id);
    if (c === undefined) {
      throw new BuildingError(`Internal error: unknown corner id ${id}.`);
    }
    return c;
  }

  /** Compute the geometry (axis, position, length) of an edge on demand. */
  geometryOf(edgeId: number): EdgeGeometry {
    const edge = this.edges.get(edgeId);
    if (edge === undefined) {
      throw new BuildingError(`Internal error: unknown edge id ${edgeId}.`);
    }
    const from = this.corners.get(edge.fromCorner)!;
    const to = this.corners.get(edge.toCorner)!;
    if (nearlyEqual(from.z, to.z)) {
      const min = Math.min(from.x, to.x);
      const max = Math.max(from.x, to.x);
      return { axis: 'horizontal', constant: from.z, min, max, length: max - min };
    }
    if (nearlyEqual(from.x, to.x)) {
      const min = Math.min(from.z, to.z);
      const max = Math.max(from.z, to.z);
      return { axis: 'vertical', constant: from.x, min, max, length: max - min };
    }
    throw new BuildingError(
      `Internal error: edge ${edgeId} is neither horizontal nor vertical.`,
    );
  }

  /** Resolve a wall reference to its current edge ids. */
  edgesForWall(wall: Wall): number[] {
    const set = this.wallToEdges.get(wallKeyToString(wallKeyOf(wall)));
    if (set === undefined || set.size === 0) return [];
    return Array.from(set);
  }

  /**
   * Names of the rooms whose walls map to this edge. After edge
   * merging a single edge can correspond to walls from one or two
   * rooms. Order is the order in which the walls were registered
   * (declaration order). Duplicates (same room appearing twice via
   * different sides on the same edge, which should never happen in
   * practice) are removed.
   */
  roomsOfEdge(edgeId: number): readonly string[] {
    const walls = this.edgeToWalls.get(edgeId);
    if (walls === undefined) {
      throw new BuildingError(`Internal error: unknown edge id ${edgeId}.`);
    }
    const seen = new Set<string>();
    const result: string[] = [];
    for (const w of walls) {
      if (!seen.has(w.roomName)) {
        seen.add(w.roomName);
        result.push(w.roomName);
      }
    }
    return result;
  }

  /** Resolved center for a room (only valid after `populate`). */
  centerOf(roomName: string): RoomCenter {
    const c = this.roomCenters.get(roomName);
    if (c === undefined) {
      throw new BuildingError(`Internal error: no resolved center for room '${roomName}'.`);
    }
    return c;
  }

  /** Spawn offset in the spawn room's local frame. */
  getSpawnOffset(): { x: number; z: number } {
    return { ...this.spawnOffset };
  }
}

// ============================================================================
// Helpers (kept outside the class to keep the class methods focused on
// the high-level steps)
// ============================================================================

function computeAttachedCenter(args: {
  room: Room;
  parentRoom: Room;
  parentCenter: RoomCenter;
  parentSide: WallSide;
  align: AlignDirection;
  offset: number;
  flushWithParent: boolean;
}): RoomCenter {
  const {
    room,
    parentRoom,
    parentCenter,
    parentSide,
    align,
    offset,
    flushWithParent,
  } = args;

  // Coordinate convention: north is -Z, south is +Z, east is +X, west is -X.
  // (Matches the existing project conventions.)
  const parentHalfW = parentRoom.width / 2;
  const parentHalfD = parentRoom.depth / 2;
  const halfW = room.width / 2;
  const halfD = room.depth / 2;
  const t = WALL_THICKNESS;

  let x: number;
  let z: number;

  if (parentSide === 'north' || parentSide === 'south') {
    // Horizontal parent wall. The new room sits north of (above) or
    // south of (below) the parent. `align` is east/west and snaps the
    // matching ends along the X axis; `offset` shifts along X.
    const parentZ =
      parentSide === 'north'
        ? parentCenter.z - parentHalfD
        : parentCenter.z + parentHalfD;

    if (flushWithParent) {
      // Inside-rooms (relative to the attach-parent) share the parent
      // wall's z-line.
      z = parentSide === 'north' ? parentZ + halfD : parentZ - halfD;
    } else {
      // Adjacent rooms sit on the opposite side of the parent wall,
      // with one wall thickness of separation between the two
      // rooms' interiors.
      z = parentSide === 'north' ? parentZ - halfD - t : parentZ + halfD + t;
    }

    // Align the new room's named end with the parent wall's named end.
    if (align === 'east') {
      const parentEastX = parentCenter.x + parentHalfW;
      x = parentEastX - halfW;
    } else if (align === 'west') {
      const parentWestX = parentCenter.x - parentHalfW;
      x = parentWestX + halfW;
    } else {
      throw new BuildingError(
        `Internal error: align '${align}' on parent side '${parentSide}'.`,
      );
    }
    // Offset shifts along X. Positive offset moves opposite to the
    // align direction.
    x += align === 'east' ? -offset : offset;
  } else {
    // Vertical parent wall. Mirror image of the horizontal case.
    const parentX =
      parentSide === 'east'
        ? parentCenter.x + parentHalfW
        : parentCenter.x - parentHalfW;

    if (flushWithParent) {
      x = parentSide === 'east' ? parentX - halfW : parentX + halfW;
    } else {
      x = parentSide === 'east' ? parentX + halfW + t : parentX - halfW - t;
    }

    if (align === 'north') {
      const parentNorthZ = parentCenter.z - parentHalfD;
      z = parentNorthZ + halfD;
    } else if (align === 'south') {
      const parentSouthZ = parentCenter.z + parentHalfD;
      z = parentSouthZ - halfD;
    } else {
      throw new BuildingError(
        `Internal error: align '${align}' on parent side '${parentSide}'.`,
      );
    }
    z += align === 'north' ? offset : -offset;
  }

  return { x, z };
}

/**
 * Return true if the `flush` direction lines up with the edge's
 * `fromCorner`. North/south are along Z (smaller z = north); east/west
 * are along X (smaller x = west).
 */
function endOfEdgeMatchesFlush(
  fromCorner: Corner,
  toCorner: Corner,
  flush: AlignDirection,
): boolean {
  switch (flush) {
    case 'west':
      return fromCorner.x < toCorner.x;
    case 'east':
      return fromCorner.x > toCorner.x;
    case 'north':
      return fromCorner.z < toCorner.z;
    case 'south':
      return fromCorner.z > toCorner.z;
  }
}

/**
 * Score an edge for flush selection: higher score = better match for
 * the requested direction. The flush direction implies a coordinate
 * axis (east/west use x, north/south use z), so the wall's axis is
 * not needed: the edge's varying-axis range is already in the right
 * frame.
 */
function scoreFlush(geom: EdgeGeometry, flush: AlignDirection): number {
  switch (flush) {
    case 'east':
      return geom.max;
    case 'west':
      return -geom.min;
    case 'south':
      return geom.max;
    case 'north':
      return -geom.min;
  }
}

/**
 * Sort split values so they fall in the order one would walk from the
 * edge's `from` corner to its `to` corner.
 */
function sortAlongFromTo(
  values: number[],
  from: Corner,
  to: Corner,
  axis: 'horizontal' | 'vertical',
): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  if (axis === 'horizontal') {
    return from.x <= to.x ? sorted : sorted.reverse();
  }
  return from.z <= to.z ? sorted : sorted.reverse();
}

/**
 * Insert a corner on the line of an existing edge at the given
 * varying-axis value.
 */
function makeCornerOnAxis(
  graph: BuildingGraph,
  geom: EdgeGeometry,
  value: number,
): number {
  // We use the public `addCorner` via a friendlier private accessor.
  // Since it lives in the same module we punch through the type.
  const x = geom.axis === 'horizontal' ? value : geom.constant;
  const z = geom.axis === 'horizontal' ? geom.constant : value;
  return (graph as unknown as { addCorner(x: number, z: number): number }).addCorner(x, z);
}
