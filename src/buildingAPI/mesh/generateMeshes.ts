/**
 * The mesh generation pass for the Building API.
 *
 * Takes a populated `BuildingGraph` (after rooms are placed, edges
 * merged, and openings recorded) plus the original room specifications
 * for floor/roof configuration, and produces:
 *
 *   - One `THREE.Group` containing all walls, floors, and roofs.
 *   - One `IAABB` per wall segment, for collision.
 *
 * This file implements steps 5 (wall meshes) and 6 (floors and roofs)
 * from the API documentation. The graph already encodes the merged
 * geometry, so step 5 is a straight walk over edges. Floors and roofs
 * are produced per room from the room-center map plus any inside-room
 * children that subtract their footprint from the parent's surface.
 */

import * as THREE from 'three';

import { WALL_HEIGHT } from '@/constants';
import type { IAABB } from '@/types';

import { WALL_THICKNESS } from '../constants';
import type { BuildingGraph } from '../graph';
import type { Edge, Opening, RoomSpec, SurfaceConfig } from '../types';

const EPS = 1e-6;
const FLOOR_Y = 0;
const ROOF_Y = WALL_HEIGHT;

/** What `generateMeshes` returns. */
export interface MeshesResult {
  group: THREE.Group;
  obstacles: IAABB[];
}

interface WallSegment {
  /** Center x in world space. */
  x: number;
  /** Center y (vertical) in world space. */
  y: number;
  /** Center z in world space. */
  z: number;
  /** Length along the wall's running axis. */
  width: number;
  /** Thickness across the wall. */
  depth: number;
  /** Vertical extent. */
  height: number;
}

export function generateMeshes(
  graph: BuildingGraph,
  roomSpecs: readonly RoomSpec[],
): MeshesResult {
  const group = new THREE.Group();
  const obstacles: IAABB[] = [];

  // Step 5: wall meshes.
  for (const edge of graph.getEdges()) {
    const segments = computeSegmentsForEdge(graph, edge);
    for (const seg of segments) {
      const mesh = createWallMesh(seg);
      group.add(mesh);
      obstacles.push(aabbOf(seg));
    }
  }

  // Step 6: floors and roofs.
  const surfaces = computeSurfaces(graph, roomSpecs);
  for (const s of surfaces) {
    const planeGroup = createSurfacePlane(s);
    group.add(planeGroup);
  }

  return { group, obstacles };
}

// ============================================================================
// Step 5: walls
// ============================================================================

/**
 * Walk an edge and produce one segment per solid section, accounting
 * for any openings on the edge.
 *
 * For an edge with no openings, the result is a single segment running
 * the full length. With openings, the result is up to (1 + 3*N + 1)
 * segments for N openings: the gaps between/around the openings plus
 * one segment below each opening (when bottom > 0) and one above each
 * opening (when top < WALL_HEIGHT).
 */
function computeSegmentsForEdge(graph: BuildingGraph, edge: Edge): WallSegment[] {
  const geom = graph.geometryOf(edge.id);
  const fromCorner = graph.getCorner(edge.fromCorner);
  const toCorner = graph.getCorner(edge.toCorner);
  const segments: WallSegment[] = [];

  // Convert a (positionAlongEdge, lengthAlongEdge, y, height) tuple
  // into a world-space WallSegment. Position is measured from
  // `min` (the smaller varying-axis value), regardless of from/to
  // direction.
  const lower = geom.min;
  const emit = (
    posMin: number,
    posMax: number,
    y: number,
    height: number,
  ): void => {
    const len = posMax - posMin;
    if (len < EPS) return;
    const center = (posMin + posMax) / 2;
    if (geom.axis === 'horizontal') {
      segments.push({
        x: center,
        y,
        z: geom.constant,
        width: len,
        depth: WALL_THICKNESS,
        height,
      });
    } else {
      segments.push({
        x: geom.constant,
        y,
        z: center,
        width: WALL_THICKNESS,
        depth: len,
        height,
      });
    }
  };

  // Openings are stored on the edge with `position` measured from
  // `fromCorner`. For an edge whose from->to direction matches the
  // ascending varying axis (e.g., from west corner to east corner),
  // `position` is identical to "distance from min". When from->to
  // runs the other way, we have to flip.
  const fromIsMin =
    geom.axis === 'horizontal'
      ? fromCorner.x <= toCorner.x
      : fromCorner.z <= toCorner.z;

  // Sort openings along the running axis from `min` to `max`.
  const openingsAlongAxis: Opening[] = edge.openings
    .map((o) => {
      const positionFromMin = fromIsMin ? o.position : geom.length - o.position;
      return { ...o, position: positionFromMin };
    })
    .sort((a, b) => a.position - b.position);

  if (openingsAlongAxis.length === 0) {
    // Solid wall: one segment from min to max, full height.
    emit(lower, lower + geom.length, WALL_HEIGHT / 2, WALL_HEIGHT);
    return segments;
  }

  // For each opening, emit:
  //   - the gap between the previous boundary and the opening's left side
  //   - a sub-segment below the opening (if bottom > 0)
  //   - a sub-segment above the opening (if top < WALL_HEIGHT)
  //
  // Then close with the gap from the last opening's right side to max.
  let cursor = lower;
  for (const o of openingsAlongAxis) {
    const halfW = o.width / 2;
    const openingMin = lower + o.position - halfW;
    const openingMax = lower + o.position + halfW;

    // Gap before the opening at full height.
    emit(cursor, openingMin, WALL_HEIGHT / 2, WALL_HEIGHT);

    // Below the opening.
    if (o.bottom > EPS) {
      emit(openingMin, openingMax, o.bottom / 2, o.bottom);
    }

    // Above the opening.
    const top = o.bottom + o.height;
    if (top < WALL_HEIGHT - EPS) {
      const aboveHeight = WALL_HEIGHT - top;
      emit(openingMin, openingMax, top + aboveHeight / 2, aboveHeight);
    }

    cursor = openingMax;
  }
  // Final gap.
  emit(cursor, lower + geom.length, WALL_HEIGHT / 2, WALL_HEIGHT);

  return segments;
}

function createWallMesh(seg: WallSegment): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(seg.width, seg.height, seg.depth);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(seg.x, seg.y, seg.z);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0x000000 }),
  );
  mesh.add(edges);
  return mesh;
}

function aabbOf(seg: WallSegment): IAABB {
  return {
    minX: seg.x - seg.width / 2,
    maxX: seg.x + seg.width / 2,
    minZ: seg.z - seg.depth / 2,
    maxZ: seg.z + seg.depth / 2,
    minY: seg.y - seg.height / 2,
    maxY: seg.y + seg.height / 2,
  };
}

// ============================================================================
// Step 6: floors and roofs
// ============================================================================

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Surface {
  rect: Rect;
  y: number;
  isRoof: boolean;
  config: SurfaceConfig;
}

const DEFAULT_SURFACE: SurfaceConfig = { color: '#ffffff' };

function computeSurfaces(
  graph: BuildingGraph,
  roomSpecs: readonly RoomSpec[],
): Surface[] {
  // For each room: its outer rectangle (interior + walls), minus the
  // outer rectangles of every direct inside-child that has its own
  // surface declared (or uses the default if the parent has no
  // surface). Surfaces inherit when omitted on an inside-child.
  const specByName = new Map<string, RoomSpec>();
  for (const spec of roomSpecs) specByName.set(spec.room.name, spec);

  // Each inside-room subtracts its rect from its parent's surface.
  // Build child lists per parent.
  const childrenOf = new Map<string, RoomSpec[]>();
  for (const spec of roomSpecs) {
    if (spec.options.inside === undefined) continue;
    const parentName = spec.options.inside.name;
    let list = childrenOf.get(parentName);
    if (list === undefined) {
      list = [];
      childrenOf.set(parentName, list);
    }
    list.push(spec);
  }

  const surfaces: Surface[] = [];

  for (const spec of roomSpecs) {
    const center = graph.centerOf(spec.room.name);
    const halfW = spec.room.width / 2 + WALL_THICKNESS / 2;
    const halfD = spec.room.depth / 2 + WALL_THICKNESS / 2;
    const outerRect: Rect = {
      minX: center.x - halfW,
      maxX: center.x + halfW,
      minZ: center.z - halfD,
      maxZ: center.z + halfD,
    };

    // Resolve effective floor/roof config. Inside-rooms inherit from
    // the parent if they omit the option; outermost rooms fall back to
    // the default.
    const floorCfg = resolveSurfaceConfig(spec, specByName, 'floor');
    const roofCfg = resolveSurfaceConfig(spec, specByName, 'roof');

    // Subtract every direct inside-child's footprint from this room's
    // surface. Each subtraction replaces the current rectangle list
    // with up to four smaller rectangles.
    const children = childrenOf.get(spec.room.name) ?? [];
    let floorRects: Rect[] = [outerRect];
    let roofRects: Rect[] = [outerRect];
    for (const child of children) {
      const childCenter = graph.centerOf(child.room.name);
      const childHalfW = child.room.width / 2 + WALL_THICKNESS / 2;
      const childHalfD = child.room.depth / 2 + WALL_THICKNESS / 2;
      const childRect: Rect = {
        minX: childCenter.x - childHalfW,
        maxX: childCenter.x + childHalfW,
        minZ: childCenter.z - childHalfD,
        maxZ: childCenter.z + childHalfD,
      };
      floorRects = floorRects.flatMap((r) => subtractRect(r, childRect));
      roofRects = roofRects.flatMap((r) => subtractRect(r, childRect));
    }

    for (const r of floorRects) {
      surfaces.push({ rect: r, y: FLOOR_Y, isRoof: false, config: floorCfg });
    }
    for (const r of roofRects) {
      surfaces.push({ rect: r, y: ROOF_Y, isRoof: true, config: roofCfg });
    }
  }

  return surfaces;
}

function resolveSurfaceConfig(
  spec: RoomSpec,
  specByName: Map<string, RoomSpec>,
  field: 'floor' | 'roof',
): SurfaceConfig {
  const direct = spec.options[field];
  if (direct !== undefined) return direct;

  // Walk the inside-chain upward looking for a defined surface.
  let cur: RoomSpec | undefined = spec;
  while (cur !== undefined) {
    if (cur.options[field] !== undefined) return cur.options[field]!;
    const parentRoom: RoomSpec['options']['inside'] = cur.options.inside;
    cur = parentRoom !== undefined ? specByName.get(parentRoom.name) : undefined;
  }
  return DEFAULT_SURFACE;
}

/**
 * Subtract `inner` from `outer`. If `inner` is fully outside `outer`,
 * returns `[outer]`. If they overlap, returns up to four strips that
 * tile the non-overlapping region.
 */
function subtractRect(outer: Rect, inner: Rect): Rect[] {
  // Clamp inner to outer; if the clamped rect is empty there is no overlap.
  const clipMinX = Math.max(outer.minX, inner.minX);
  const clipMaxX = Math.min(outer.maxX, inner.maxX);
  const clipMinZ = Math.max(outer.minZ, inner.minZ);
  const clipMaxZ = Math.min(outer.maxZ, inner.maxZ);
  if (clipMaxX - clipMinX < EPS || clipMaxZ - clipMinZ < EPS) {
    return [outer];
  }

  const strips: Rect[] = [];

  // North strip (smaller Z): from outer.minZ to clipMinZ across full width.
  if (clipMinZ - outer.minZ > EPS) {
    strips.push({
      minX: outer.minX,
      maxX: outer.maxX,
      minZ: outer.minZ,
      maxZ: clipMinZ,
    });
  }
  // South strip (larger Z): from clipMaxZ to outer.maxZ across full width.
  if (outer.maxZ - clipMaxZ > EPS) {
    strips.push({
      minX: outer.minX,
      maxX: outer.maxX,
      minZ: clipMaxZ,
      maxZ: outer.maxZ,
    });
  }
  // West strip (smaller X): inside the inner's z-range, from outer.minX to clipMinX.
  if (clipMinX - outer.minX > EPS) {
    strips.push({
      minX: outer.minX,
      maxX: clipMinX,
      minZ: clipMinZ,
      maxZ: clipMaxZ,
    });
  }
  // East strip (larger X): inside the inner's z-range, from clipMaxX to outer.maxX.
  if (outer.maxX - clipMaxX > EPS) {
    strips.push({
      minX: clipMaxX,
      maxX: outer.maxX,
      minZ: clipMinZ,
      maxZ: clipMaxZ,
    });
  }
  return strips;
}

function createSurfacePlane(surface: Surface): THREE.Group {
  const group = new THREE.Group();
  const { rect, y, isRoof, config } = surface;
  const width = rect.maxX - rect.minX;
  const depth = rect.maxZ - rect.minZ;
  const centerX = (rect.minX + rect.maxX) / 2;
  const centerZ = (rect.minZ + rect.maxZ) / 2;

  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(config.color) }),
  );
  // Plane geometry is defined in the X-Y plane by default; rotate so it
  // lies in the X-Z plane facing up. For the roof, we still want it to
  // face down (visible from inside), but a single-sided material won't
  // matter for a solid roof in this aesthetic; we rotate the same way
  // either way to keep grid orientation consistent.
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(centerX, y, centerZ);
  // Push roofs ever so slightly down to avoid z-fighting if anything
  // else lands at the same height.
  if (isRoof) plane.position.y = y;
  group.add(plane);

  if (config.grid !== undefined) {
    const gridLines = createGridLines(width, depth, config.grid);
    gridLines.position.set(centerX, y + 0.001, centerZ);
    group.add(gridLines);
  }

  return group;
}

function createGridLines(
  width: number,
  depth: number,
  grid: NonNullable<SurfaceConfig['grid']>,
): THREE.LineSegments {
  // Pick the number of divisions on the larger axis; scale the smaller
  // axis proportionally so cells are square.
  const larger = Math.max(width, depth);
  const requestedDivisions =
    grid.divisions ?? Math.max(1, Math.floor(larger));
  const cellSize = larger / requestedDivisions;
  const xDivisions = Math.max(1, Math.round(width / cellSize));
  const zDivisions = Math.max(1, Math.round(depth / cellSize));
  const halfW = width / 2;
  const halfD = depth / 2;

  const points: number[] = [];
  for (let i = 0; i <= xDivisions; i++) {
    const x = -halfW + (i * width) / xDivisions;
    points.push(x, 0, -halfD, x, 0, halfD);
  }
  for (let i = 0; i <= zDivisions; i++) {
    const z = -halfD + (i * depth) / zDivisions;
    points.push(-halfW, 0, z, halfW, 0, z);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const material = new THREE.LineBasicMaterial({ color: new THREE.Color(grid.color) });
  return new THREE.LineSegments(geometry, material);
}