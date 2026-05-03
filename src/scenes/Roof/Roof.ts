import * as THREE from 'three';

const ROOF_HEIGHT = 3;

interface RoofParams {
  width: number;
  depth: number;
}

const createGrid = (width: number, depth: number) => {
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const points: number[] = [];

  const xDivisions = Math.round(width);
  const zDivisions = Math.round(depth);

  for (let i = 0; i <= xDivisions; i++) {
    const x = -halfWidth + (i * width) / xDivisions;
    points.push(x, 0, -halfDepth, x, 0, halfDepth);
  }

  for (let i = 0; i <= zDivisions; i++) {
    const z = -halfDepth + (i * depth) / zDivisions;
    points.push(-halfWidth, 0, z, halfWidth, 0, z);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const material = new THREE.LineBasicMaterial({ color: 0x000000 });

  return new THREE.LineSegments(geometry, material);
};

export class Roof extends THREE.Group {
  constructor({ width, depth }: RoofParams) {
    super();

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = ROOF_HEIGHT;

    const grid = createGrid(width, depth);
    grid.position.y = ROOF_HEIGHT;

    this.add(plane, grid);
  }
}
