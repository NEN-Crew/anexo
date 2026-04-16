import * as THREE from 'three';

export const createGrid = (scene: THREE.Scene) => {
  const grid = new THREE.GridHelper(100, 100, 0x000000, 0x000000)
  scene.add(grid)
};
