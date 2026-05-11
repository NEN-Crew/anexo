/**
 * Central type definitions for the Building API.
 *
 * Authors of buildings interact with `RoomOptions`, `DoorOptions`,
 * `WindowOptions`, `SurfaceConfig`, `GridConfig`, `BuildResult`, and
 * `AlignDirection`. Everything else in this file is internal to the
 * implementation but is collected here so there is a single place to
 * look for "what types does this API use."
 */

import type * as THREE from 'three';

import type { IAABB } from '@/types';

import type { Room, Wall } from './entities';

// ----------------------------------------------------------------------------
// Author-facing types
// ----------------------------------------------------------------------------

/**
 * Direction names used for `RoomOptions.align`, `DoorOptions.flush`, and
 * `WindowOptions.flush`. The valid value depends on the orientation of the
 * referenced wall: `'east'` and `'west'` are valid for north/south walls;
 * `'north'` and `'south'` are valid for east/west walls.
 */
export type AlignDirection = 'north' | 'south' | 'east' | 'west';

/**
 * The set of named sides on a room. Each `Room` instance exposes one `Wall`
 * per side as a property (e.g., `room.north`).
 */
export type WallSide = 'north' | 'south' | 'east' | 'west';

/** Configuration for a floor or roof surface. */
export interface SurfaceConfig {
  /** CSS color string used as the surface fill. */
  color: string;
  /** If present, overlays a grid on the surface. If omitted, no grid is drawn. */
  grid?: GridConfig;
}

/** Configuration for the optional grid overlay on a surface. */
export interface GridConfig {
  /**
   * Number of grid divisions along the larger of the surface's two
   * dimensions. The smaller dimension scales proportionally. If omitted,
   * defaults to one division per meter on the larger dimension (rounded
   * down to an integer), giving roughly 1m grid spacing across surfaces
   * of any size.
   */
  divisions?: number;
  /** CSS color string used for the grid lines. */
  color: string;
}

/** Options accepted by `Building.addRoom`. */
export interface RoomOptions {
  /** East-west extent of the room in meters. Must be positive. */
  width: number;
  /** North-south extent of the room in meters. Must be positive. */
  depth: number;

  /**
   * A wall of a previously declared room. The new room's corresponding
   * wall is placed flush against this wall. Required for every room
   * except the one declaring `playerSpawn` (which sits at the world
   * origin).
   */
  attach?: Wall;
  /**
   * Which end of the new room's matching wall lines up with which end of
   * the parent wall. Valid values depend on the parent wall's orientation
   * (see `AlignDirection`).
   */
  align?: AlignDirection;
  /**
   * Distance in meters to shift the new room along the parent wall.
   * Positive values shift in the direction opposite of `align`; negative
   * values shift in the same direction as `align`. Defaults to 0.
   */
  offset?: number;

  /**
   * Marks this room as living inside another room's footprint. The two
   * rooms share floor space; this room's walls become interior partitions
   * except where they coincide with the parent's exterior walls.
   */
  inside?: Room;

  /**
   * Marks this room as the spawn room. Its center is placed at world
   * origin, anchoring all other rooms. `true` places the spawn at the
   * room's center. An `{ x, z }` object offsets the spawn from the room's
   * center by the given amounts in the room's local frame, in meters.
   * Exactly one room in a building must declare `playerSpawn`.
   */
  playerSpawn?: true | { x: number; z: number };

  /**
   * Configures this room's floor. If omitted on an inside-room, the floor
   * is inherited from the parent. If omitted on an outermost room, a
   * default plain white floor with no grid is used.
   */
  floor?: SurfaceConfig;
  /** Same shape and inheritance rules as `floor`. */
  roof?: SurfaceConfig;

  /**
   * If true (default), the four wall meshes of this room are rendered
   * with black outline edges around each box. Set to false to turn the
   * outlines off for this room.
   *
   * When a wall is shared between two rooms (e.g. an interior wall),
   * outlines are drawn if either room enables them.
   */
  edgeLines?: boolean;
}

/** Options accepted by `Building.addDoor`. */
export interface DoorOptions {
  /** Door width in meters. Defaults to 1.2. */
  width?: number;
  /** Door height in meters. Defaults to 2.2. Doors always start at the floor. */
  height?: number;
  /**
   * Shift the door's center along the wall by the given amount, in meters.
   * Defaults to 0 (centered along the overlapping portion of the wall(s)).
   * Cannot be combined with `flush`.
   */
  offset?: number;
  /**
   * Place the door flush against one end of the wall instead of centered.
   * Valid values depend on wall orientation, same rules as `AlignDirection`.
   * Cannot be combined with `offset`.
   */
  flush?: AlignDirection;
}

/** Options accepted by `Building.addWindow`. */
export interface WindowOptions {
  /** Window width in meters. Defaults to 1.0. */
  width?: number;
  /** Window height in meters. Defaults to 1.0. */
  height?: number;
  /** Distance from the floor to the bottom of the window in meters. Defaults to 1.0. */
  bottom?: number;
  /**
   * Shift the window's center along the wall by the given amount, in meters.
   * Defaults to 0 (centered along the overlapping portion of the wall(s)).
   * Cannot be combined with `flush`.
   */
  offset?: number;
  /**
   * Place the window flush against one end of the wall instead of centered.
   * Valid values depend on wall orientation, same rules as `AlignDirection`.
   * Cannot be combined with `offset`.
   */
  flush?: AlignDirection;
}

/** What `Building.build()` produces. */
export interface BuildResult {
  /** Three.js group containing all walls, floors, and roofs. Add this to the scene. */
  group: THREE.Group;
  /** Collision boxes, one per wall segment. Pass to `applyMovement`. */
  obstacles: IAABB[];
  /** World-space coordinates where the player should spawn, with Y set to `CAMERA_HEIGHT`. */
  spawnPoint: THREE.Vector3;
}

// ----------------------------------------------------------------------------
// Internal specification types
// ----------------------------------------------------------------------------

/**
 * The specification recorded by `Building.addRoom`. Holds the original
 * room handle plus the resolved options. Geometry is not computed here;
 * it is computed by `build()` from this spec list.
 *
 * @internal
 */
export interface RoomSpec {
  room: Room;
  options: RoomOptions;
}

/**
 * The specification recorded by `Building.addDoor`. Resolution to a
 * specific edge happens during `build()`, not at the time of the call.
 *
 * @internal
 */
export interface DoorSpec {
  wallA: Wall;
  wallB: Wall | undefined;
  options: DoorOptions;
}

/**
 * The specification recorded by `Building.addWindow`. Resolution to a
 * specific edge happens during `build()`, not at the time of the call.
 *
 * @internal
 */
export interface WindowSpec {
  wallA: Wall;
  wallB: Wall | undefined;
  options: WindowOptions;
}

// ----------------------------------------------------------------------------
// Internal graph types
// ----------------------------------------------------------------------------

/**
 * A corner is a 2D point where walls meet. Identified by a numeric `id`
 * assigned at insertion time so edges can reference it stably.
 *
 * Corners only exist inside `build()`. They are built fresh on every call
 * to `build()` and discarded when the call returns.
 *
 * @internal
 */
export interface Corner {
  id: number;
  x: number;
  z: number;
}

/**
 * An edge is a wall segment between two corners. Position, length, and
 * orientation are derived from the two corners on demand. Edges are
 * always axis-aligned in this API.
 *
 * Edges only exist inside `build()`. They are built fresh on every call
 * to `build()` and discarded when the call returns.
 *
 * @internal
 */
export interface Edge {
  id: number;
  fromCorner: number;
  toCorner: number;
  openings: Opening[];
}

/**
 * An opening is a hole in an edge: a door or a window. Stored on its
 * parent edge in the edge's local frame, where `position` is the distance
 * from the edge's `fromCorner` to the opening's center.
 *
 * @internal
 */
export interface Opening {
  /** Distance from the edge's `fromCorner` to the opening's center, in meters. */
  position: number;
  /** Width of the opening along the edge, in meters. */
  width: number;
  /** Height of the opening, in meters. */
  height: number;
  /** Distance from the floor to the bottom of the opening, in meters. */
  bottom: number;
}

/**
 * Geometric description of an edge, derived from its two corners. `axis`
 * indicates whether the edge runs along X (horizontal) or Z (vertical);
 * `constant` is the value of the fixed axis; `min` and `max` are the
 * inclusive bounds on the varying axis with `min <= max`.
 *
 * @internal
 */
export interface EdgeGeometry {
  axis: 'horizontal' | 'vertical';
  constant: number;
  min: number;
  max: number;
  length: number;
}

// ----------------------------------------------------------------------------
// Re-exports of project-level types used by the public API
// ----------------------------------------------------------------------------

export type { IAABB };
