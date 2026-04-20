import * as THREE from 'three';
import { DEPTH, HEIGHT, POSITION, WIDTH } from './constants';

export const createPlayerMarker = (
  scene: THREE.Scene,
) => {
  const geometry = new THREE.BoxGeometry(WIDTH, HEIGHT, DEPTH);

  const fillMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });

  const edgesMaterial = new THREE.LineBasicMaterial({
    color: 0x000000,
  });

  const mesh = new THREE.Mesh(geometry, fillMaterial);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    edgesMaterial
  );

  mesh.position.set(POSITION.x, POSITION.y, POSITION.z);
  edges.position.set(POSITION.x, POSITION.y, POSITION.z);

  scene.add(mesh);
  scene.add(edges);
};
