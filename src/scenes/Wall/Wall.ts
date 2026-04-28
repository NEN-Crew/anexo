import * as THREE from 'three';
import type { IAABB } from '@/types';

const HEIGHT = 3;

interface WallParams {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export class Wall extends THREE.Mesh {
  private width: number;
  private depth: number;

  constructor({ x, z, width, depth }: WallParams) {
    const geometry = new THREE.BoxGeometry(width, HEIGHT, depth);
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    super(geometry, material);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: 0x000000 })
    );
    this.add(edges);

    this.position.set(x, HEIGHT / 2, z);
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
