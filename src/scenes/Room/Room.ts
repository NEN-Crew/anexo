import * as THREE from 'three';
import type { IAABB } from '@/types';
import { Wall } from '../Wall';
import { Roof } from '../Roof';

interface RoomParams {
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
}

interface Decoration extends THREE.Object3D {
  getAABB(): IAABB;
}

const WALL_THICKNESS = 0.2;

export class Room extends THREE.Group {
  private walls: Wall[];
  private decorations: Decoration[] = [];

  constructor({ centerX, centerZ, width, depth }: RoomParams) {
    super();
    this.position.set(centerX, 0, centerZ);

    const halfWidth = width / 2;
    const halfDepth = depth / 2;
    const t = WALL_THICKNESS;

    this.walls = [
      // front wall: spans inner width, sits at outer Z
      new Wall({ x: 0, z: -halfDepth - t/2, width, depth: t }),
      // back wall: spans inner width, sits at outer Z
      new Wall({ x: 0, z: halfDepth + t/2, width, depth: t }),
      // left wall: spans full outer depth (owns corners), sits at outer X
      new Wall({ x: -halfWidth - t/2, z: 0, width: t, depth: depth + 2*t }),
      // right wall: spans full outer depth (owns corners), sits at outer X
      new Wall({ x: halfWidth + t/2, z: 0, width: t, depth: depth + 2*t }),
    ];

    this.walls.forEach(wall => this.add(wall));

    this.add(new Roof({
      width: width + 2 * WALL_THICKNESS,
      depth: depth + 2 * WALL_THICKNESS,
    }));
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
