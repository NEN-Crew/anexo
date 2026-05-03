import * as THREE from 'three';
import type { IAABB } from '@/types';
import { WALL_HEIGHT } from '@/constants';
import { Wall } from '../Wall';
import { Roof } from '../Roof';

type WallSide = 'front' | 'back' | 'left' | 'right';

interface Opening {
  wall: WallSide;
  position: number;
  width: number;
  height: number;
  bottom: number;
}

interface RoomParams {
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  openings?: Opening[];
}

interface Decoration extends THREE.Object3D {
  getAABB(): IAABB;
}

const WALL_THICKNESS = 0.2;

export class Room extends THREE.Group {
  private walls: Wall[] = [];
  private decorations: Decoration[] = [];

  constructor({ centerX, centerZ, width, depth, openings = [] }: RoomParams) {
    super();
    this.position.set(centerX, 0, centerZ);

    const halfWidth = width / 2;
    const halfDepth = depth / 2;
    const t = WALL_THICKNESS;

    const findOpening = (side: WallSide) => openings.find(o => o.wall === side);

    // Front wall: runs along X at z = -halfDepth - t/2, length = width
    this.buildHorizontalWall({
      z: -halfDepth - t/2,
      length: width,
      opening: findOpening('front'),
    });

    // Back wall: runs along X at z = +halfDepth + t/2, length = width
    this.buildHorizontalWall({
      z: halfDepth + t/2,
      length: width,
      opening: findOpening('back'),
    });

    // Left wall: runs along Z at x = -halfWidth - t/2, length = depth + 2*t
    this.buildVerticalWall({
      x: -halfWidth - t/2,
      length: depth + 2*t,
      opening: findOpening('left'),
    });

    // Right wall: runs along Z at x = +halfWidth + t/2, length = depth + 2*t
    this.buildVerticalWall({
      x: halfWidth + t/2,
      length: depth + 2*t,
      opening: findOpening('right'),
    });

    this.add(new Roof({
      width: width + 2 * WALL_THICKNESS,
      depth: depth + 2 * WALL_THICKNESS,
    }));
  }

  private buildHorizontalWall({ z, length, opening }: {
    z: number;
    length: number;
    opening?: Opening;
  }) {
    if (!opening) {
      this.addWall({ x: 0, z, width: length, depth: WALL_THICKNESS });
      return;
    }

    const halfLength = length / 2;
    const openingLeft = opening.position - opening.width / 2;
    const openingRight = opening.position + opening.width / 2;

    // Segment to the left of the opening
    const leftWidth = openingLeft - (-halfLength);
    if (leftWidth > 0) {
      this.addWall({
        x: -halfLength + leftWidth / 2,
        z,
        width: leftWidth,
        depth: WALL_THICKNESS,
      });
    }

    // Segment to the right of the opening
    const rightWidth = halfLength - openingRight;
    if (rightWidth > 0) {
      this.addWall({
        x: halfLength - rightWidth / 2,
        z,
        width: rightWidth,
        depth: WALL_THICKNESS,
      });
    }

    // Segment below the opening (if opening doesn't touch the floor)
    if (opening.bottom > 0) {
      this.addWall({
        x: opening.position,
        z,
        y: opening.bottom / 2,
        width: opening.width,
        depth: WALL_THICKNESS,
        height: opening.bottom,
      });
    }

    // Segment above the opening (if opening doesn't touch the ceiling)
    const openingTop = opening.bottom + opening.height;
    if (openingTop < WALL_HEIGHT) {
      const aboveHeight = WALL_HEIGHT - openingTop;
      this.addWall({
        x: opening.position,
        z,
        y: openingTop + aboveHeight / 2,
        width: opening.width,
        depth: WALL_THICKNESS,
        height: aboveHeight,
      });
    }
  }

  private buildVerticalWall({ x, length, opening }: {
    x: number;
    length: number;
    opening?: Opening;
  }) {
    if (!opening) {
      this.addWall({ x, z: 0, width: WALL_THICKNESS, depth: length });
      return;
    }

    const halfLength = length / 2;
    const openingNear = opening.position - opening.width / 2;
    const openingFar = opening.position + opening.width / 2;

    // Segment to the front of the opening (lower Z)
    const nearWidth = openingNear - (-halfLength);
    if (nearWidth > 0) {
      this.addWall({
        x,
        z: -halfLength + nearWidth / 2,
        width: WALL_THICKNESS,
        depth: nearWidth,
      });
    }

    // Segment to the back of the opening (higher Z)
    const farWidth = halfLength - openingFar;
    if (farWidth > 0) {
      this.addWall({
        x,
        z: halfLength - farWidth / 2,
        width: WALL_THICKNESS,
        depth: farWidth,
      });
    }

    // Segment below the opening
    if (opening.bottom > 0) {
      this.addWall({
        x,
        z: opening.position,
        y: opening.bottom / 2,
        width: WALL_THICKNESS,
        depth: opening.width,
        height: opening.bottom,
      });
    }

    // Segment above the opening
    const openingTop = opening.bottom + opening.height;
    if (openingTop < WALL_HEIGHT) {
      const aboveHeight = WALL_HEIGHT - openingTop;
      this.addWall({
        x,
        z: opening.position,
        y: openingTop + aboveHeight / 2,
        width: WALL_THICKNESS,
        depth: opening.width,
        height: aboveHeight,
      });
    }
  }

  private addWall(params: {
    x: number;
    z: number;
    width: number;
    depth: number;
    y?: number;
    height?: number;
  }) {
    const wall = new Wall(params);
    this.walls.push(wall);
    this.add(wall);
  }

  addDecoration(decoration: Decoration) {
    this.add(decoration);
    this.decorations.push(decoration);
  }

  getObstacles(): IAABB[] {
    const offsetX = this.position.x;
    const offsetZ = this.position.z;

    const translate = (aabb: IAABB): IAABB => ({
      minX: aabb.minX + offsetX,
      maxX: aabb.maxX + offsetX,
      minZ: aabb.minZ + offsetZ,
      maxZ: aabb.maxZ + offsetZ,
    });

    return [
      ...this.walls.map(wall => translate(wall.getAABB())),
      ...this.decorations.map(d => translate(d.getAABB())),
    ];
  }
}
