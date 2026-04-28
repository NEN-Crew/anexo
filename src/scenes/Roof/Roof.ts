import * as THREE from 'three';

const ROOF_SIZE = 100;
const GRID_DIVISIONS = 100;

export class Roof extends THREE.Group {
  constructor() {
    super();

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOF_SIZE, ROOF_SIZE),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    plane.rotation.x = -Math.PI / 2;

    const grid = new THREE.GridHelper(ROOF_SIZE, GRID_DIVISIONS, 0x000000, 0x000000);
    grid.position.y = 3;

    // without this line THREE.Group is just an empty container
    this.add(plane, grid);
  }
}
