import * as THREE from 'three';

export const createGrid = (scene: THREE.Scene) => {
  // 100*100 squares grid
  const grid = new THREE.GridHelper(100, 100, 0x000000, 0x000000)
  scene.add(grid)
};
