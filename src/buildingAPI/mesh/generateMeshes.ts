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
 *
 * Corner handling: at each end of an edge, if a perpendicular edge
 * meets at the same corner, the edge is adjusted along its own axis
 * by `WALL_THICKNESS / 2` to produce clean L-joints with no gap and
 * no overlap. Vertical edges (east/west walls) extend outward past
 * the corner; horizontal edges (north/south walls) retract inward,
 * butting into the inside face of the perpendicular wall. With no
 * perpendicular edge at a corner (e.g. two collinear segments split
 * by a doorway), the end is left flush.
 *
 * Outline edges (when enabled): drawn per logical edge, not per
 * segment. One outline = the wall's outer rectangle on both faces,
 * plus a frame around each opening on both faces. Internal seams
 * between segments (created by opening cuts) are not drawn.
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

/**
 * The information needed to draw outline lines for one logical edge.
 * Computed alongside the segments so the lines come from the same
 * (post-corner-adjustment) bounds as the meshes.
 */
interface EdgeOutlineInfo {
  axis: 'horizontal' | 'vertical';
  /** Fixed coordinate on the perpendicular axis (the wall's plane). */
  constant: number;
  /** Min along the running axis, post-corner-adjustment. */
  lower: number;
  /** Max along the running axis, post-corner-adjustment. */
  upper: number;
  /** Openings translated into the effective coordinate frame (positions from `lower`). */
  openings: Opening[];
}

export function generateMeshes(
  graph: BuildingGraph,
  roomSpecs: readonly RoomSpec[],
): MeshesResult {
  const group = new THREE.Group();
  const obstacles: IAABB[] = [];

  // Build a per-room edgeLines map. Default is true (existing
  // behavior) when a room omits the option.
  const edgeLinesByRoom = new Map<string, boolean>();
  for (const spec of roomSpecs) {
    edgeLinesByRoom.set(spec.room.name, spec.options.edgeLines ?? true);
  }

  // Step 5: wall meshes.
  for (const edge of graph.getEdges()) {
    // OR the edgeLines flag across every room that owns this edge.
    // A merged interior wall belongs to two rooms; if either room
    // wants outlines, the wall is rendered with outlines.
    const owningRooms = graph.roomsOfEdge(edge.id);
    let showEdges = false;
    for (const roomName of owningRooms) {
      if (edgeLinesByRoom.get(roomName) ?? true) {
        showEdges = true;
        break;
      }
    }

    const { segments, outline } = computeSegmentsForEdge(graph, edge);
    for (const seg of segments) {
      const mesh = createWallMesh(seg);
      group.add(mesh);
      obstacles.push(aabbOf(seg));
    }
    if (showEdges) {
      group.add(createEdgeOutline(outline));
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
 * Also returns the outline info for the edge as a whole, so the caller
 * can draw a single outline per logical wall instead of one per segment.
 */
function computeSegmentsForEdge(
  graph: BuildingGraph,
  edge: Edge,
): { segments: WallSegment[]; outline: EdgeOutlineInfo } {
  const geom = graph.geometryOf(edge.id);
  const fromCorner = graph.getCorner(edge.fromCorner);
  const toCorner = graph.getCorner(edge.toCorner);
  const segments: WallSegment[] = [];

  // Compute per-end adjustments along the running axis. Positive values
  // grow the edge outward past the corner; negative values retract it
  // inward.
  const { adjustMin, adjustMax } = getCornerAdjustments(graph, edge, geom);

  // Effective bounds along the running axis after corner adjustments.
  const lower = geom.min - adjustMin;
  const upper = geom.min + geom.length + adjustMax;
  const effectiveLength = upper - lower;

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
  // `fromCorner`. Translate them into the effective coordinate system
  // (where 0 == lower) by accounting for from/to direction and the
  // min-end corner adjustment.
  const fromIsMin =
    geom.axis === 'horizontal'
      ? fromCorner.x <= toCorner.x
      : fromCorner.z <= toCorner.z;

  const openingsAlongAxis: Opening[] = edge.openings
    .map((o) => {
      const positionFromGeomMin = fromIsMin
        ? o.position
        : geom.length - o.position;
      const positionFromLower = positionFromGeomMin + adjustMin;
      return { ...o, position: positionFromLower };
    })
    .sort((a, b) => a.position - b.position);

  const outline: EdgeOutlineInfo = {
    axis: geom.axis,
    constant: geom.constant,
    lower,
    upper,
    openings: openingsAlongAxis,
  };

  if (openingsAlongAxis.length === 0) {
    emit(lower, lower + effectiveLength, WALL_HEIGHT / 2, WALL_HEIGHT);
    return { segments, outline };
  }

  let cursor = lower;
  for (const o of openingsAlongAxis) {
    const halfW = o.width / 2;
    const openingMin = lower + o.position - halfW;
    const openingMax = lower + o.position + halfW;

    emit(cursor, openingMin, WALL_HEIGHT / 2, WALL_HEIGHT);

    if (o.bottom > EPS) {
      emit(openingMin, openingMax, o.bottom / 2, o.bottom);
    }

    const top = o.bottom + o.height;
    if (top < WALL_HEIGHT - EPS) {
      const aboveHeight = WALL_HEIGHT - top;
      emit(openingMin, openingMax, top + aboveHeight / 2, aboveHeight);
    }

    cursor = openingMax;
  }
  emit(cursor, lower + effectiveLength, WALL_HEIGHT / 2, WALL_HEIGHT);

  return { segments, outline };
}

/**
 * For each end of `edge` (the min end and the max end along the running
 * axis), decide how to adjust the edge's length at that end.
 *
 * - Vertical edges extend outward by `WALL_THICKNESS / 2` at any end
 *   where a perpendicular (horizontal) edge meets at the shared corner.
 * - Horizontal edges retract inward by `WALL_THICKNESS / 2` at any end
 *   where a perpendicular (vertical) edge meets at the shared corner.
 * - Otherwise (no perpendicular edge at the corner), the end stays flush.
 */
function getCornerAdjustments(
  graph: BuildingGraph,
  edge: Edge,
  geom: ReturnType<BuildingGraph['geometryOf']>,
): { adjustMin: number; adjustMax: number } {
  const fromCorner = graph.getCorner(edge.fromCorner);
  const toCorner = graph.getCorner(edge.toCorner);

  const fromIsMin =
    geom.axis === 'horizontal'
      ? fromCorner.x <= toCorner.x
      : fromCorner.z <= toCorner.z;
  const minCornerId = fromIsMin ? edge.fromCorner : edge.toCorner;
  const maxCornerId = fromIsMin ? edge.toCorner : edge.fromCorner;

  const perpendicularAxis = geom.axis === 'horizontal' ? 'vertical' : 'horizontal';
  const sign = geom.axis === 'vertical' ? +1 : -1;
  const half = WALL_THICKNESS / 2;

  const hasPerpendicularAt = (cornerId: number): boolean => {
    for (const other of graph.getEdges()) {
      if (other.id === edge.id) continue;
      if (other.fromCorner !== cornerId && other.toCorner !== cornerId) continue;
      if (graph.geometryOf(other.id).axis === perpendicularAxis) return true;
    }
    return false;
  };

  return {
    adjustMin: hasPerpendicularAt(minCornerId) ? sign * half : 0,
    adjustMax: hasPerpendicularAt(maxCornerId) ? sign * half : 0,
  };
}

function createWallMesh(seg: WallSegment): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(seg.width, seg.height, seg.depth);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(seg.x, seg.y, seg.z);
  return mesh;
}

/**
 * Build outline lines for one logical edge.
 *
 * Drawn on both the front and back faces of the wall (offset by
 * ±WALL_THICKNESS/2 on the perpendicular axis):
 *   - the wall's outer rectangle (top, bottom, two verticals at the ends)
 *   - one rectangle around each opening (top, bottom, two verticals)
 *
 * No lines along the wall's thickness; just the front and back face
 * silhouettes plus opening frames.
 */
function createEdgeOutline(info: EdgeOutlineInfo): THREE.LineSegments {
  const { axis, constant, lower, upper, openings } = info;
  const halfT = WALL_THICKNESS / 2;
  const points: number[] = [];

  for (const faceOffset of [-halfT, +halfT]) {
    pushRectOnFace(
      points,
      axis,
      constant + faceOffset,
      lower,
      upper,
      0,
      WALL_HEIGHT,
    );
    for (const o of openings) {
      const halfW = o.width / 2;
      const openingMin = lower + o.position - halfW;
      const openingMax = lower + o.position + halfW;
      const openingTop = o.bottom + o.height;
      pushRectOnFace(
        points,
        axis,
        constant + faceOffset,
        openingMin,
        openingMax,
        o.bottom,
        openingTop,
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(points, 3),
  );
  const material = new THREE.LineBasicMaterial({ color: 0x000000 });
  return new THREE.LineSegments(geometry, material);
}

/**
 * Push the four lines (top, bottom, two verticals) of a rectangle that
 * lies on the wall's plane. `axis` is the wall's running axis;
 * `planeCoord` is the perpendicular-axis coordinate of the face;
 * `[runMin, runMax]` and `[yMin, yMax]` define the rectangle.
 */
function pushRectOnFace(
  out: number[],
  axis: 'horizontal' | 'vertical',
  planeCoord: number,
  runMin: number,
  runMax: number,
  yMin: number,
  yMax: number,
): void {
  const pointAt = (run: number, y: number): [number, number, number] =>
    axis === 'horizontal' ? [run, y, planeCoord] : [planeCoord, y, run];

  const bl = pointAt(runMin, yMin);
  const br = pointAt(runMax, yMin);
  const tl = pointAt(runMin, yMax);
  const tr = pointAt(runMax, yMax);

  out.push(...bl, ...br); // bottom
  out.push(...tl, ...tr); // top
  out.push(...bl, ...tl); // left vertical
  out.push(...br, ...tr); // right vertical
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
  const specByName = new Map<string, RoomSpec>();
  for (const spec of roomSpecs) specByName.set(spec.room.name, spec);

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

    const floorCfg = resolveSurfaceConfig(spec, specByName, 'floor');
    const roofCfg = resolveSurfaceConfig(spec, specByName, 'roof');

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

  let cur: RoomSpec | undefined = spec;
  while (cur !== undefined) {
    if (cur.options[field] !== undefined) return cur.options[field]!;
    const parentRoom: RoomSpec['options']['inside'] = cur.options.inside;
    cur = parentRoom !== undefined ? specByName.get(parentRoom.name) : undefined;
  }
  return DEFAULT_SURFACE;
}

function subtractRect(outer: Rect, inner: Rect): Rect[] {
  const clipMinX = Math.max(outer.minX, inner.minX);
  const clipMaxX = Math.min(outer.maxX, inner.maxX);
  const clipMinZ = Math.max(outer.minZ, inner.minZ);
  const clipMaxZ = Math.min(outer.maxZ, inner.maxZ);
  if (clipMaxX - clipMinX < EPS || clipMaxZ - clipMinZ < EPS) {
    return [outer];
  }

  const strips: Rect[] = [];

  if (clipMinZ - outer.minZ > EPS) {
    strips.push({
      minX: outer.minX,
      maxX: outer.maxX,
      minZ: outer.minZ,
      maxZ: clipMinZ,
    });
  }
  if (outer.maxZ - clipMaxZ > EPS) {
    strips.push({
      minX: outer.minX,
      maxX: outer.maxX,
      minZ: clipMaxZ,
      maxZ: outer.maxZ,
    });
  }
  if (clipMinX - outer.minX > EPS) {
    strips.push({
      minX: outer.minX,
      maxX: clipMinX,
      minZ: clipMinZ,
      maxZ: clipMaxZ,
    });
  }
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
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(centerX, y, centerZ);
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
