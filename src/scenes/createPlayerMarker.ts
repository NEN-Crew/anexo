import * as THREE from 'three';

export const createPlayerMarker = (
  scene: THREE.Scene,
  width: number,
  height: number,
  depth: number,
  position: { x: number; y: number; z: number },
) => {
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

  mesh.position.set(position.x, position.y, position.z);
  edges.position.set(position.x, position.y, position.z);

  scene.add(mesh);
  scene.add(edges);
};