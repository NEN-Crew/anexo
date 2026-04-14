import * as THREE from 'three';

export const createPlayerMarker = (scene: THREE.Scene) => {
  const width = 1;
  const height = 1.5;
  const depth = 1;

  const geometry = new THREE.BoxGeometry(width, height, depth);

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

  mesh.position.set(0, height / 2, -10);
  edges.position.set(0, height / 2, -10);

  scene.add(mesh);
  scene.add(edges);
};
