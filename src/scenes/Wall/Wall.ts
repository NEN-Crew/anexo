import * as THREE from 'three';
import type { IAABB } from '@/types';
import { WALL_HEIGHT } from '@/constants';

interface WallParams {
  x: number;
  z: number;
  width: number;
  depth: number;
  y?: number;
  height?: number;
}

export class Wall extends THREE.Mesh {
  private width: number;
  private depth: number;

  constructor({ x, z, width, depth, y, height }: WallParams) {
    const wallHeight = height ?? WALL_HEIGHT;
    const wallY = y ?? wallHeight / 2;

    const geometry = new THREE.BoxGeometry(width, wallHeight, depth);
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    super(geometry, material);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: 0x000000 })
    );
    this.add(edges);

    this.position.set(x, wallY, z);
    this.width = width;
    this.depth = depth;
  }

  getAABB(): IAABB {
    return {
      minX: this.position.x - this.width / 2,
      maxX: this.position.x + this.width / 2,
      minZ: this.position.z - this.depth / 2,
      maxZ: this.position.z + this.depth / 2,
    };
  }
};
