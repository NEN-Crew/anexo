import { Wall } from './Wall';

/**
 * A named, axis-aligned rectangular region of floor space in a building.
 *
 * Rooms are produced by `Building.addRoom`. Authors do not construct them
 * directly. Each room exposes its four walls as named properties (`north`,
 * `south`, `east`, `west`) for use as anchors in subsequent `addRoom`,
 * `addDoor`, and `addWindow` calls.
 *
 * A `Room` is a coordinate-free handle. It carries the room's identity
 * and dimensions but **not** its world-space position. World coordinates
 * only exist after `Building.build()` runs, and the result is reflected
 * in the meshes inside `BuildResult.group`, not on this handle.
 *
 * The `Room` object is read-only from the author's perspective. Do not
 * mutate it.
 */
export class Room {
  /** The room's name. Unique within its building. */
  public readonly name: string;
  /** East-west extent of the room in meters. */
  public readonly width: number;
  /** North-south extent of the room in meters. */
  public readonly depth: number;

  /** This room's north wall reference. */
  public readonly north: Wall;
  /** This room's south wall reference. */
  public readonly south: Wall;
  /** This room's east wall reference. */
  public readonly east: Wall;
  /** This room's west wall reference. */
  public readonly west: Wall;

  /** @internal */
  constructor(args: { name: string; width: number; depth: number }) {
    this.name = args.name;
    this.width = args.width;
    this.depth = args.depth;

    this.north = new Wall(this, 'north');
    this.south = new Wall(this, 'south');
    this.east = new Wall(this, 'east');
    this.west = new Wall(this, 'west');
  }
}
