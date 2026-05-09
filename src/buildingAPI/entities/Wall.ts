import type { Room } from './Room';
import type { WallSide } from '../types';

/**
 * A reference to one side of a room. Used as an anchor for `addDoor`,
 * `addWindow`, `attach`, and `align`.
 *
 * `Wall` holds identity (the room and the side); it does not point at an
 * edge in the graph. The graph does not exist until `build()` runs, and
 * even after it exists, edge merging may split the underlying edge into
 * multiple edges. A reference based on identity remains valid through
 * those splits. When the system needs to resolve a `Wall` to one or more
 * edges, it queries the graph by identity at that moment.
 *
 * Authors do not construct `Wall` instances directly. They obtain them
 * from a `Room`'s named properties (`room.north`, `room.south`, etc.).
 */
export class Wall {
  /** The room this wall belongs to. */
  public readonly room: Room;
  /** Which side of the room this wall is on. */
  public readonly side: WallSide;

  /** @internal */
  constructor(room: Room, side: WallSide) {
    this.room = room;
    this.side = side;
  }
}
