import * as THREE from 'three';

const FLOOR_SIZE = 100;
const GRID_DIVISIONS = 100;

export class Floor extends THREE.Group {
  constructor() {
    super();

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    plane.rotation.x = -Math.PI / 2;

    const grid = new THREE.GridHelper(FLOOR_SIZE, GRID_DIVISIONS, 0x000000, 0x000000);
    grid.position.y = 0.001;

    // without this line THREE.Group is just an empty container
    this.add(plane, grid);
  }
}
