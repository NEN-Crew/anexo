import * as THREE from 'three';
import type { IAABB } from '@/types';

const WIDTH = 1;
const HEIGHT = 1.3;
const DEPTH = 1;
const POSITION = { x: 0, y: HEIGHT / 2, z: -10 };
const INTERACTION_RANGE = 2.5;

export class PlayerMarker extends THREE.Mesh {
  constructor() {
    const geometry = new THREE.BoxGeometry(WIDTH, HEIGHT, DEPTH);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    super(geometry, material);
  
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: 0x000000 })
    );
    this.add(edges);
  
    this.position.set(POSITION.x, POSITION.y, POSITION.z);
  }

  getAABB(): IAABB {
    return {
      minX: this.position.x - WIDTH / 2,
      maxX: this.position.x + WIDTH / 2,
      minZ: this.position.z - DEPTH / 2,
      maxZ: this.position.z + DEPTH / 2,
      minY: this.position.y - HEIGHT / 2,
      maxY: this.position.y + HEIGHT / 2,
    };
  }

  isPlayerNear(playerPosition: THREE.Vector3): boolean {
    const dx = playerPosition.x - this.position.x;
    const dz = playerPosition.z - this.position.z;
    return dx * dx + dz * dz <= INTERACTION_RANGE * INTERACTION_RANGE;
  }
};
