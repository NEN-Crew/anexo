/**
 * Internal constants for the Building API.
 *
 * These are not part of the public API; they parameterize the
 * implementation. If a future version of the API exposes per-wall
 * thickness or per-building thickness, the constants here become defaults.
 */

/**
 * Thickness of every wall in a building, in meters. Authors do not control
 * this; the API treats wall thickness as a fixed property of the system.
 *
 * The value matches the convention used by the project's existing `Wall`
 * class so visual proportions are preserved during the migration.
 */
export const WALL_THICKNESS = 0.2;

/** Default door width in meters, used when `DoorOptions.width` is omitted. */
export const DEFAULT_DOOR_WIDTH = 1.2;

/** Default door height in meters, used when `DoorOptions.height` is omitted. */
export const DEFAULT_DOOR_HEIGHT = 2.2;

/** Default window width in meters, used when `WindowOptions.width` is omitted. */
export const DEFAULT_WINDOW_WIDTH = 1.0;

/** Default window height in meters, used when `WindowOptions.height` is omitted. */
export const DEFAULT_WINDOW_HEIGHT = 1.0;

/**
 * Default distance from the floor to the bottom of a window in meters,
 * used when `WindowOptions.bottom` is omitted.
 */
export const DEFAULT_WINDOW_BOTTOM = 1.0;
