/**
 * Internal data structure that turns a list of room, door, and window
 * specifications into a merged corner-and-edge graph with openings placed
 * on edges. Constructed inside `Building.build()` and lives only for the
 * duration of that call.
 *
 * Lifecycle:
 *   1. `populate(roomSpecs)`        — resolve centers, build edges, merge overlaps.
 *   2. `placeOpenings(doors, windows)` — resolve each opening to an edge.
 *   3. The mesh generator reads the graph via the read-only accessors below.
 *
 * Coordinate convention: north = -Z, south = +Z, east = +X, west = -X.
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
  private readonly roomCenters = new Map<string, RoomCenter>();

  // Bidirectional mapping between (room, side) walls and their edge ids.
  // Splits and merges keep both maps in sync so wall lookups stay O(1).
  private readonly wallToEdges = new Map<string, Set<number>>();
  private readonly edgeToWalls = new Map<number, WallKey[]>();

  private spawnOffset: { x: number; z: number } = { x: 0, z: 0 };

  // ==========================================================================
  // Steps 1-3: populate
  // ==========================================================================

  /**
   * Resolve room centers, contribute corners and edges, merge overlaps.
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
        // The spawn room sits at world origin; an explicit `playerSpawn`
        // object only adjusts where the player appears within it.
        this.roomCenters.set(room.name, { x: 0, z: 0 });
        if (options.playerSpawn !== true) {
          this.spawnOffset = {
            x: options.playerSpawn.x,
            z: options.playerSpawn.z,
          };
        }
        continue;
      }

      const parentWall = options.attach!;
      const align = options.align!;
      const parentCenter = this.roomCenters.get(parentWall.room.name);
      if (parentCenter === undefined) {
        throw new BuildingError(
          `Internal error: parent room '${parentWall.room.name}' has no resolved center ` +
            `when placing '${room.name}'.`,
        );
      }

      const center = computeAttachedCenter({
        room,
        parentRoom: parentWall.room,
        parentCenter,
        parentSide: parentWall.side,
        align,
        offset: options.offset ?? 0,
        // `inside` is only geometrically meaningful when the inside-parent
        // is the same room as the attach-parent. Otherwise it is purely a
        // semantic declaration for the overlap check.
        flushWithParent:
          options.inside !== undefined &&
          options.inside.name === parentWall.room.name,
      });
      this.roomCenters.set(room.name, center);
    }
  }

  private checkRoomOverlaps(roomSpecs: readonly RoomSpec[]): void {
    // Rooms nested via `inside` (directly or transitively) are allowed to
    // overlap their parent's footprint. Anything else that overlaps is an error.
    const insideOf = new Map<string, string>();
    for (const spec of roomSpecs) {
      if (spec.options.inside !== undefined) {
        insideOf.set(spec.room.name, spec.options.inside.name);
      }
    }

    const isInsideOf = (a: string, b: string): boolean => {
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
        const overlapX = a.minX < b.maxX - EPS && b.minX < a.maxX - EPS;
        const overlapZ = a.minZ < b.maxZ - EPS && b.minZ < a.maxZ - EPS;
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

      // Corners sit on the wall centerline. Including half the wall
      // thickness on each side ensures adjacent rooms share corner positions
      // exactly, which is what `addCorner`'s deduplication relies on.
      const halfW = spec.room.width / 2 + WALL_THICKNESS / 2;
      const halfD = spec.room.depth / 2 + WALL_THICKNESS / 2;

      const swCorner = this.addCorner(center.x - halfW, center.z + halfD);
      const seCorner = this.addCorner(center.x + halfW, center.z + halfD);
      const neCorner = this.addCorner(center.x + halfW, center.z - halfD);
      const nwCorner = this.addCorner(center.x - halfW, center.z - halfD);

      // Horizontal walls run west-to-east, vertical walls south-to-north.
      // Downstream code relies on this convention.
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
    // O(n^3) worst case; Might need refactoring. 
    // n is small (dozens of rooms) so this is fine.
    // Splits invalidate the edge id list, so we restart the scan after every
    // modification.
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
      throw new BuildingError('Internal error: edge merging failed to converge.');
    }
  }

  /**
   * If `a` and `b` lie on the same line and overlap, split and/or merge them
   * so the result has no overlap. Returns true if anything changed.
   */
  private tryReconcile(aId: number, bId: number): boolean {
    const aGeom = this.geometryOf(aId);
    const bGeom = this.geometryOf(bId);

    if (aGeom.axis !== bGeom.axis) return false;
    if (!nearlyEqual(aGeom.constant, bGeom.constant)) return false;

    const overlapMin = Math.max(aGeom.min, bGeom.min);
    const overlapMax = Math.min(aGeom.max, bGeom.max);
    if (overlapMax - overlapMin < EPS) return false;

    // Identical endpoints: merge directly.
    if (nearlyEqual(aGeom.min, bGeom.min) && nearlyEqual(aGeom.max, bGeom.max)) {
      this.mergeEdgeInto(bId, aId);
      return true;
    }

    // Otherwise split whichever edge has the other's endpoint(s) inside it,
    // then let the next iteration pick up the now-identical pieces.
    const splitAt: number[] = [];
    if (bGeom.min > aGeom.min + EPS && bGeom.min < aGeom.max - EPS) splitAt.push(bGeom.min);
    if (bGeom.max > aGeom.min + EPS && bGeom.max < aGeom.max - EPS) splitAt.push(bGeom.max);
    if (splitAt.length > 0) {
      this.splitEdge(aId, splitAt);
      return true;
    }

    const splitB: number[] = [];
    if (aGeom.min > bGeom.min + EPS && aGeom.min < bGeom.max - EPS) splitB.push(aGeom.min);
    if (aGeom.max > bGeom.min + EPS && aGeom.max < bGeom.max - EPS) splitB.push(aGeom.max);
    if (splitB.length > 0) {
      this.splitEdge(bId, splitB);
      return true;
    }

    return false;
  }

  // ==========================================================================
  // Step 4: place openings
  // ==========================================================================

  /** Resolve each door and window spec to an edge and record the opening. */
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

    // Opening's position is its center's distance from the edge's fromCorner.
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

    // Stacked openings (e.g. window above door at different heights) are
    // not supported: any horizontal overlap is treated as a conflict.
    for (const existing of edge.openings) {
      const existingHalfW = existing.width / 2;
      const existingMin = existing.position - existingHalfW;
      const existingMax = existing.position + existingHalfW;
      const newMin = position - halfW;
      const newMax = position + halfW;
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
   * Pick one edge from the candidates. With multiple candidates, `flush`
   * disambiguates by selecting the edge whose end matches that direction.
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
          others.length === 0 ? 'exterior' : others.map(wallKeyToString).join(', ');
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
    const fromCorner = this.corners.get(this.edges.get(args.edgeId)!.fromCorner)!;
    const toCorner = this.corners.get(this.edges.get(args.edgeId)!.toCorner)!;
    const flushAtFromCorner = endOfEdgeMatchesFlush(fromCorner, toCorner, args.flush);
    const halfW = args.openingWidth / 2;
    return flushAtFromCorner ? halfW : geom.length - halfW;
  }

  // ==========================================================================
  // Primitive operations on the graph
  // ==========================================================================

  /**
   * Insert a corner at `(x, z)`, returning an existing corner's id if one
   * is already there. This deduplication is what lets adjacent rooms share
   * corners without a separate welding pass.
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

  private addEdge(fromId: number, toId: number): number {
    const id = this.nextEdgeId++;
    this.edges.set(id, { id, fromCorner: fromId, toCorner: toId, openings: [] });
    this.edgeToWalls.set(id, []);
    return id;
  }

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
   * Split `id` at every value in `splitAtValues` (in varying-axis world
   * coordinates). The original edge is removed; new edges inherit its wall
   * associations. Only called during step 3, before openings are placed.
   */
  private splitEdge(id: number, splitAtValues: number[]): void {
    const original = this.edges.get(id);
    if (original === undefined) {
      throw new BuildingError(`Internal error: splitEdge called on unknown edge ${id}.`);
    }
    if (original.openings.length > 0) {
      throw new BuildingError(
        `Internal error: splitEdge called on edge ${id} which already has openings.`,
      );
    }
    const geom = this.geometryOf(id);
    const fromCorner = this.corners.get(original.fromCorner)!;
    const toCorner = this.corners.get(original.toCorner)!;
    const ascending = sortAlongFromTo(splitAtValues, fromCorner, toCorner, geom.axis);

    const wallKeys = this.edgeToWalls.get(id) ?? [];
    const wallKeyStrings = wallKeys.map(wallKeyToString);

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
   * Merge `sourceId` into `targetId`. Both must have identical geometry
   * and no openings yet.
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

  getEdges(): readonly Edge[] {
    return Array.from(this.edges.values());
  }

  getCorner(id: number): Corner {
    const c = this.corners.get(id);
    if (c === undefined) {
      throw new BuildingError(`Internal error: unknown corner id ${id}.`);
    }
    return c;
  }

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

  edgesForWall(wall: Wall): number[] {
    const set = this.wallToEdges.get(wallKeyToString(wallKeyOf(wall)));
    if (set === undefined || set.size === 0) return [];
    return Array.from(set);
  }

  /**
   * Names of the rooms whose walls map to this edge. After merging, a
   * single edge can correspond to walls from one or two rooms. Returned in
   * declaration order, deduplicated.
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

  centerOf(roomName: string): RoomCenter {
    const c = this.roomCenters.get(roomName);
    if (c === undefined) {
      throw new BuildingError(`Internal error: no resolved center for room '${roomName}'.`);
    }
    return c;
  }

  getSpawnOffset(): { x: number; z: number } {
    return { ...this.spawnOffset };
  }
}

// ============================================================================
// Helpers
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

  const parentHalfW = parentRoom.width / 2;
  const parentHalfD = parentRoom.depth / 2;
  const halfW = room.width / 2;
  const halfD = room.depth / 2;
  const t = WALL_THICKNESS;

  let x: number;
  let z: number;

  if (parentSide === 'north' || parentSide === 'south') {
    const parentZ =
      parentSide === 'north'
        ? parentCenter.z - parentHalfD
        : parentCenter.z + parentHalfD;

    if (flushWithParent) {
      // Inside-room: share the parent wall's z-line.
      z = parentSide === 'north' ? parentZ + halfD : parentZ - halfD;
    } else {
      // Adjacent room: one wall thickness of separation between interiors.
      z = parentSide === 'north' ? parentZ - halfD - t : parentZ + halfD + t;
    }

    if (align === 'east') {
      x = parentCenter.x + parentHalfW - halfW;
    } else if (align === 'west') {
      x = parentCenter.x - parentHalfW + halfW;
    } else {
      throw new BuildingError(
        `Internal error: align '${align}' on parent side '${parentSide}'.`,
      );
    }
    // Positive offset moves opposite to the align direction.
    x += align === 'east' ? -offset : offset;
  } else {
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
      z = parentCenter.z - parentHalfD + halfD;
    } else if (align === 'south') {
      z = parentCenter.z + parentHalfD - halfD;
    } else {
      throw new BuildingError(
        `Internal error: align '${align}' on parent side '${parentSide}'.`,
      );
    }
    z += align === 'north' ? offset : -offset;
  }

  return { x, z };
}

/** True if the `flush` direction lines up with the edge's `fromCorner`. */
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

/** Score an edge for flush selection; higher score wins. */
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

/** Sort split values along the walk from `from` to `to`. */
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

/** Insert a corner on `geom`'s line at the given varying-axis value. */
function makeCornerOnAxis(
  graph: BuildingGraph,
  geom: EdgeGeometry,
  value: number,
): number {
  const x = geom.axis === 'horizontal' ? value : geom.constant;
  const z = geom.axis === 'horizontal' ? geom.constant : value;
  return (graph as unknown as { addCorner(x: number, z: number): number }).addCorner(x, z);
}