/**
 * Error classes thrown by the Building API.
 *
 * Every error extends `BuildingError` so a single `catch` can handle any
 * problem the API might throw. Each subclass exposes the relevant context
 * (room name, wall side, dimensions, etc.) as readable properties so
 * tooling and tests can inspect failures without parsing message strings.
 *
 * Errors fire in two regimes:
 *
 *   - **Eager**: thrown from the `addRoom` / `addDoor` / `addWindow` call
 *     that caused them. Used when the problem is detectable from the call
 *     alone, without geometry. Gives the best stack trace.
 *
 *   - **At `build()`**: thrown from `Building.build()`. Used when the
 *     problem only becomes visible once room centers have been resolved
 *     and the corner-and-edge graph has been built (e.g., two walls
 *     failing to share an edge, or a wall reference resolving to multiple
 *     edges with no disambiguation).
 */

/**
 * Base class for every error thrown by the Building API. Catch this to
 * handle any building error generically.
 */
export class BuildingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BuildingError';
  }
}

/**
 * Thrown by `Building.addRoom` when the given name is already used by
 * another room in the same building. (Eager.)
 */
export class DuplicateRoomNameError extends BuildingError {
  public readonly roomName: string;

  constructor(roomName: string) {
    super(`Room name '${roomName}' is already used in this building.`);
    this.name = 'DuplicateRoomNameError';
    this.roomName = roomName;
  }
}

/**
 * Thrown when a dimension on a `RoomOptions`, `DoorOptions`, or
 * `WindowOptions` is non-positive where positive is required. (Eager.)
 */
export class InvalidDimensionsError extends BuildingError {
  public readonly detail: string;

  constructor(detail: string) {
    super(`Invalid dimensions: ${detail}`);
    this.name = 'InvalidDimensionsError';
    this.detail = detail;
  }
}

/**
 * Thrown when an `align` direction is incompatible with the orientation
 * of the wall it is being applied to. North/south walls accept `'east'`
 * or `'west'`; east/west walls accept `'north'` or `'south'`. (Eager.)
 */
export class InvalidAlignError extends BuildingError {
  public readonly wallSide: string;
  public readonly align: string;

  constructor(wallSide: string, align: string) {
    super(
      `align: '${align}' is not valid for a ${wallSide} wall. ` +
        `North/south walls accept 'east' or 'west'; east/west walls accept 'north' or 'south'.`,
    );
    this.name = 'InvalidAlignError';
    this.wallSide = wallSide;
    this.align = align;
  }
}

/**
 * Thrown by `Building.addRoom` when more than one room declares
 * `playerSpawn`. Exactly one room in a building must declare it. (Eager.)
 */
export class DuplicatePlayerSpawnError extends BuildingError {
  public readonly firstRoom: string;
  public readonly secondRoom: string;

  constructor(firstRoom: string, secondRoom: string) {
    super(
      `Multiple rooms declared playerSpawn: '${firstRoom}' and '${secondRoom}'. ` +
        `Exactly one room must declare it.`,
    );
    this.name = 'DuplicatePlayerSpawnError';
    this.firstRoom = firstRoom;
    this.secondRoom = secondRoom;
  }
}

/**
 * Thrown when a `Wall` reference passed to `addRoom`, `addDoor`, or
 * `addWindow` does not belong to the building it is being used in.
 * (Eager.)
 */
export class WallNotFoundError extends BuildingError {
  public readonly detail: string;

  constructor(detail: string) {
    super(`Wall not found: ${detail}`);
    this.name = 'WallNotFoundError';
    this.detail = detail;
  }
}

/**
 * Thrown at `build()` time when a door or window references a wall whose
 * identity resolves to multiple edges, and no `flush` or `offset` was
 * given to disambiguate. The candidate edges are exposed for tooling.
 */
export class AmbiguousWallError extends BuildingError {
  public readonly wallReference: string;
  public readonly candidates: ReadonlyArray<{
    length: number;
    neighbor: string;
  }>;

  constructor(
    wallReference: string,
    candidates: ReadonlyArray<{ length: number; neighbor: string }>,
    formattedMessage: string,
  ) {
    super(formattedMessage);
    this.name = 'AmbiguousWallError';
    this.wallReference = wallReference;
    this.candidates = candidates;
  }
}

/**
 * Thrown at `build()` time when a two-wall `addDoor` or `addWindow` call
 * references walls that do not resolve to the same edge after merging.
 */
export class IncompatibleWallsError extends BuildingError {
  public readonly wallA: string;
  public readonly wallB: string;

  constructor(wallA: string, wallB: string) {
    super(
      `Walls ${wallA} and ${wallB} do not share an edge after merging. ` +
        `The two-wall form of addDoor/addWindow requires walls that occupy the same physical space.`,
    );
    this.name = 'IncompatibleWallsError';
    this.wallA = wallA;
    this.wallB = wallB;
  }
}

/**
 * Thrown when an opening's footprint does not fit on its wall, or when
 * two openings overlap on the same edge. Fires at `build()` time, since
 * the conflict is only visible after edge merging.
 */
export class InvalidPlacementError extends BuildingError {
  public readonly detail: string;

  constructor(detail: string) {
    super(`Invalid placement: ${detail}`);
    this.name = 'InvalidPlacementError';
    this.detail = detail;
  }
}

/**
 * Thrown at `build()` time when two rooms' footprints overlap without
 * one being declared `inside` the other. Adjacent rooms (whose walls
 * share an edge but whose footprints do not overlap) and properly
 * declared inside-room relationships do not trigger this error.
 */
export class OverlappingRoomsError extends BuildingError {
  public readonly roomA: string;
  public readonly roomB: string;

  constructor(roomA: string, roomB: string) {
    super(
      `Rooms '${roomA}' and '${roomB}' have overlapping floor footprints ` +
        `but neither is declared 'inside' the other. ` +
        `If this is intentional, declare the inside relationship; otherwise check the dimensions and offsets.`,
    );
    this.name = 'OverlappingRoomsError';
    this.roomA = roomA;
    this.roomB = roomB;
  }
}
