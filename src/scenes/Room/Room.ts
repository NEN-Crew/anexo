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

interface SegmentSpec {
  along: number;
  length: number;
  y?: number;
  height?: number;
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

    // Front wall
    this.buildHorizontalWall({
      z: -halfDepth - t/2,
      length: width,
      opening: findOpening('front'),
    });

    // Back wall
    this.buildHorizontalWall({
      z: halfDepth + t/2,
      length: width,
      opening: findOpening('back'),
    });

    // Left wall
    this.buildVerticalWall({
      x: -halfWidth - t/2,
      length: depth + 2*t,
      opening: findOpening('left'),
    });

    // Right wall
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

  private computeSegments(length: number, opening?: Opening): SegmentSpec[] {
    if (!opening) {
      return [{ along: 0, length }];
    }

    const segments: SegmentSpec[] = [];
    const halfLength = length / 2;
    const openingStart = opening.position - opening.width / 2;
    const openingEnd = opening.position + opening.width / 2;

    // Segment before the opening (lower coordinate side)
    const beforeLength = openingStart - (-halfLength);
    if (beforeLength > 0) {
      segments.push({
        along: -halfLength + beforeLength / 2,
        length: beforeLength,
      });
    }

    // Segment after the opening (higher coordinate side)
    const afterLength = halfLength - openingEnd;
    if (afterLength > 0) {
      segments.push({
        along: halfLength - afterLength / 2,
        length: afterLength,
      });
    }

    // Segment below the opening (if opening doesn't touch the floor)
    if (opening.bottom > 0) {
      segments.push({
        along: opening.position,
        length: opening.width,
        y: opening.bottom / 2,
        height: opening.bottom,
      });
    }

    // Segment above the opening (if opening doesn't touch the ceiling)
    const openingTop = opening.bottom + opening.height;
    if (openingTop < WALL_HEIGHT) {
      const aboveHeight = WALL_HEIGHT - openingTop;
      segments.push({
        along: opening.position,
        length: opening.width,
        y: openingTop + aboveHeight / 2,
        height: aboveHeight,
      });
    }

    return segments;
  }

  private buildHorizontalWall({ z, length, opening }: {
    z: number;
    length: number;
    opening?: Opening;
  }) {
    for (const seg of this.computeSegments(length, opening)) {
      this.addWall({
        x: seg.along,
        z,
        width: seg.length,
        depth: WALL_THICKNESS,
        y: seg.y,
        height: seg.height,
      });
    }
  }

  private buildVerticalWall({ x, length, opening }: {
    x: number;
    length: number;
    opening?: Opening;
  }) {
    for (const seg of this.computeSegments(length, opening)) {
      this.addWall({
        x,
        z: seg.along,
        width: WALL_THICKNESS,
        depth: seg.length,
        y: seg.y,
        height: seg.height,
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
      minY: aabb.minY,
      maxY: aabb.maxY,
    });

    return [
      ...this.walls.map(wall => translate(wall.getAABB())),
      ...this.decorations.map(d => translate(d.getAABB())),
    ];
  }
}
