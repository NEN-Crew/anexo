import * as THREE from 'three';

import { CAMERA_HEIGHT } from '@/constants';

import { Room } from './Room';
import type { Wall } from './Wall';
import {
  BuildingError,
  DuplicatePlayerSpawnError,
  DuplicateRoomNameError,
  InvalidAlignError,
  InvalidDimensionsError,
  WallNotFoundError,
} from '../errors';
import { BuildingGraph } from '../graph';
import { generateMeshes } from '../mesh';
import type {
  AlignDirection,
  BuildResult,
  DoorOptions,
  DoorSpec,
  RoomOptions,
  RoomSpec,
  WallSide,
  WindowOptions,
  WindowSpec,
} from '../types';

/**
 * Top-level container for an authored building.
 *
 * Authoring is split into two phases:
 *
 *   1. **Declaration.** `addRoom`, `addDoor`, and `addWindow` collect
 *      specifications. They do not compute coordinates or produce meshes,
 *      and only perform validation that is detectable from the call alone
 *      (name uniqueness, positive dimensions, walls belonging to this
 *      building).
 *
 *   2. **Resolution.** `build()` resolves centers, builds the corner-and-
 *      edge graph, merges overlapping edges, places openings, and produces
 *      wall, floor, and roof meshes.
 *
 * A `Room` returned from `addRoom` carries identity and dimensions but no
 * world coordinates; those only exist after `build()`.
 */
export class Building {
  private readonly rooms = new Map<string, Room>();
  private readonly roomSpecs: RoomSpec[] = [];
  private readonly doorSpecs: DoorSpec[] = [];
  private readonly windowSpecs: WindowSpec[] = [];

  private spawnRoomName: string | undefined;

  /**
   * Record a room specification on the building.
   *
   * @returns a `Room` handle. Its `north`/`south`/`east`/`west` walls
   *   serve as anchors for subsequent `addRoom`/`addDoor`/`addWindow` calls.
   * @throws `DuplicateRoomNameError` if `name` is already used.
   * @throws `InvalidDimensionsError` if `width` or `depth` is non-positive.
   * @throws `WallNotFoundError` if `attach` references a wall whose room
   *   is not in this building.
   * @throws `InvalidAlignError` if `align` is incompatible with the
   *   attached wall's orientation.
   * @throws `DuplicatePlayerSpawnError` if a previous room already declared
   *   `playerSpawn`.
   * @throws `BuildingError` if neither `playerSpawn` nor `attach` is set,
   *   or if `attach` is set but `align` is missing.
   */
  addRoom(name: string, options: RoomOptions): Room {
    if (this.rooms.has(name)) {
      throw new DuplicateRoomNameError(name);
    }
    if (options.width <= 0 || options.depth <= 0) {
      throw new InvalidDimensionsError(
        `room '${name}' must have positive width and depth ` +
          `(got ${options.width} × ${options.depth})`,
      );
    }

    if (options.playerSpawn !== undefined) {
      if (this.spawnRoomName !== undefined) {
        throw new DuplicatePlayerSpawnError(this.spawnRoomName, name);
      }
    } else {
      if (options.attach === undefined) {
        throw new BuildingError(
          `Room '${name}' has no playerSpawn and no attach. ` +
            `Every room except the spawn room must specify attach.`,
        );
      }
      if (options.align === undefined) {
        throw new BuildingError(
          `Room '${name}' has attach but no align. ` +
            `align is required when attach is set.`,
        );
      }

      this.assertWallBelongsToBuilding(options.attach, `addRoom('${name}')`);
      this.assertAlignCompatibleWithWall(options.attach.side, options.align);

      if (options.inside !== undefined) {
        this.assertRoomBelongsToBuilding(options.inside, `addRoom('${name}')`);
      }
    }

    const room = new Room({ name, width: options.width, depth: options.depth });

    this.rooms.set(name, room);
    this.roomSpecs.push({ room, options });

    if (options.playerSpawn !== undefined) {
      this.spawnRoomName = name;
    }

    return room;
  }

  /**
   * Record a door specification on one or two walls. The wall reference is
   * resolved during `build()`, so geometry-dependent errors
   * (`AmbiguousWallError`, `IncompatibleWallsError`, `InvalidPlacementError`)
   * fire from `build()`, not from here.
   *
   * @throws `WallNotFoundError` if a wall reference's room does not
   *   belong to this building.
   * @throws `InvalidDimensionsError` if `width` or `height` is non-positive.
   * @throws `BuildingError` if `flush` and `offset` are both provided.
   */
  addDoor(wallA: Wall, options?: DoorOptions): void;
  addDoor(wallA: Wall, wallB: Wall, options?: DoorOptions): void;
  addDoor(
    wallA: Wall,
    wallBOrOptions?: Wall | DoorOptions,
    maybeOptions?: DoorOptions,
  ): void {
    const { wallB, options } = this.normalizeOpeningArgs(wallBOrOptions, maybeOptions);

    this.assertWallBelongsToBuilding(wallA, 'addDoor');
    if (wallB !== undefined) {
      this.assertWallBelongsToBuilding(wallB, 'addDoor');
    }
    this.assertOpeningOptionsValid(options, 'door');

    this.doorSpecs.push({ wallA, wallB, options });
  }

  /**
   * Record a window specification on one or two walls. Same semantics as
   * `addDoor`, with different defaults and a `bottom` field for the
   * distance from the floor to the bottom of the window.
   *
   * @throws `WallNotFoundError` if a wall reference's room does not
   *   belong to this building.
   * @throws `InvalidDimensionsError` if `width`, `height`, or `bottom`
   *   is invalid.
   * @throws `BuildingError` if `flush` and `offset` are both provided.
   */
  addWindow(wallA: Wall, options?: WindowOptions): void;
  addWindow(wallA: Wall, wallB: Wall, options?: WindowOptions): void;
  addWindow(
    wallA: Wall,
    wallBOrOptions?: Wall | WindowOptions,
    maybeOptions?: WindowOptions,
  ): void {
    const { wallB, options } = this.normalizeOpeningArgs(wallBOrOptions, maybeOptions);

    this.assertWallBelongsToBuilding(wallA, 'addWindow');
    if (wallB !== undefined) {
      this.assertWallBelongsToBuilding(wallB, 'addWindow');
    }
    this.assertOpeningOptionsValid(options, 'window');

    this.windowSpecs.push({ wallA, wallB, options });
  }

  /** Look up a room by name. Returns `undefined` if no such room exists. */
  getRoom(name: string): Room | undefined {
    return this.rooms.get(name);
  }

  /**
   * Resolve the collected specifications into Three.js objects and
   * collision data. This is the only call that produces geometry.
   *
   * @returns the scene group, collision obstacles, and player spawn point.
   * @throws `BuildingError` if no room declared `playerSpawn`.
   * @throws `OverlappingRoomsError`, `AmbiguousWallError`,
   *   `IncompatibleWallsError`, `InvalidPlacementError` for
   *   geometry-dependent failures.
   */
  build(): BuildResult {
    if (this.spawnRoomName === undefined) {
      throw new BuildingError(
        'No room declared playerSpawn. Exactly one room must declare it.',
      );
    }

    const graph = new BuildingGraph();
    graph.populate(this.roomSpecs);
    graph.placeOpenings(this.doorSpecs, this.windowSpecs);
    const { group, obstacles } = generateMeshes(graph, this.roomSpecs);

    const spawnOffset = graph.getSpawnOffset();
    const spawnPoint = new THREE.Vector3(
      spawnOffset.x,
      CAMERA_HEIGHT,
      spawnOffset.z,
    );

    return { group, obstacles, spawnPoint };
  }

  // --------------------------------------------------------------------------
  // Internal accessors (used by tests and future build steps)
  // --------------------------------------------------------------------------

  /** @internal */
  getRoomSpecs(): readonly RoomSpec[] {
    return this.roomSpecs;
  }

  /** @internal */
  getDoorSpecs(): readonly DoorSpec[] {
    return this.doorSpecs;
  }

  /** @internal */
  getWindowSpecs(): readonly WindowSpec[] {
    return this.windowSpecs;
  }

  /** @internal */
  getSpawnRoomName(): string | undefined {
    return this.spawnRoomName;
  }

  // --------------------------------------------------------------------------
  // Validation helpers
  // --------------------------------------------------------------------------

  private normalizeOpeningArgs<TOptions>(
    wallBOrOptions: Wall | TOptions | undefined,
    maybeOptions: TOptions | undefined,
  ): { wallB: Wall | undefined; options: TOptions } {
    // Distinguish the two overloads by structural shape: a Wall has a
    // `side` string and a `room` reference, neither of which appear on a
    // door/window options object.
    if (this.isWall(wallBOrOptions)) {
      return {
        wallB: wallBOrOptions,
        options: (maybeOptions ?? ({} as TOptions)),
      };
    }
    return {
      wallB: undefined,
      options: ((wallBOrOptions as TOptions | undefined) ?? ({} as TOptions)),
    };
  }

  private isWall(candidate: unknown): candidate is Wall {
    if (candidate === undefined || candidate === null) return false;
    if (typeof candidate !== 'object') return false;
    const obj = candidate as { side?: unknown; room?: unknown };
    return typeof obj.side === 'string' && typeof obj.room === 'object';
  }

  private assertWallBelongsToBuilding(wall: Wall, context: string): void {
    if (this.rooms.get(wall.room.name) !== wall.room) {
      throw new WallNotFoundError(
        `wall '${wall.room.name}.${wall.side}' referenced by ${context} ` +
          `does not belong to this building`,
      );
    }
  }

  private assertRoomBelongsToBuilding(room: Room, context: string): void {
    if (this.rooms.get(room.name) !== room) {
      throw new WallNotFoundError(
        `room '${room.name}' referenced by ${context} ` +
          `does not belong to this building`,
      );
    }
  }

  private assertAlignCompatibleWithWall(side: WallSide, align: AlignDirection): void {
    const horizontal = side === 'north' || side === 'south';
    const validForHorizontal = align === 'east' || align === 'west';
    const validForVertical = align === 'north' || align === 'south';
    if (horizontal && !validForHorizontal) {
      throw new InvalidAlignError(side, align);
    }
    if (!horizontal && !validForVertical) {
      throw new InvalidAlignError(side, align);
    }
  }

  private assertOpeningOptionsValid(
    options: DoorOptions | WindowOptions,
    kind: 'door' | 'window',
  ): void {
    if (options.width !== undefined && options.width <= 0) {
      throw new InvalidDimensionsError(
        `${kind} width must be positive (got ${options.width})`,
      );
    }
    if (options.height !== undefined && options.height <= 0) {
      throw new InvalidDimensionsError(
        `${kind} height must be positive (got ${options.height})`,
      );
    }
    if (kind === 'window') {
      const bottom = (options as WindowOptions).bottom;
      if (bottom !== undefined && bottom < 0) {
        throw new InvalidDimensionsError(
          `window bottom must be non-negative (got ${bottom})`,
        );
      }
    }
    if (options.flush !== undefined && options.offset !== undefined) {
      throw new BuildingError(
        `${kind} cannot specify both flush and offset; use one or the other`,
      );
    }
  }
}