import * as THREE from 'three';

const WIDTH = 1;
const HEIGHT = 1.5;
const DEPTH = 1;
const POSITION = { x: 0, y: HEIGHT / 2, z: -10 };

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
};
