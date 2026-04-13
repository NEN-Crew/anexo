import type { IMouseState } from '@/types';
import * as THREE from 'three';

export const applyMovement = (
  camera: THREE.PerspectiveCamera,
  delta: number,
  keys: Record<string, boolean>,
  mouseState: IMouseState,
  speed: number,
) => {
  camera.rotation.order = 'YXZ';
  camera.rotation.y = mouseState.yaw;
  camera.rotation.x = mouseState.pitch;

  const direction = new THREE.Vector3();
  if (keys['KeyW']) direction.z -= 1;
  if (keys['KeyS']) direction.z += 1;
  if (keys['KeyA']) direction.x -= 1;
  if (keys['KeyD']) direction.x += 1;
  direction.normalize();

  if (direction.length() > 0) {
    const move = direction.applyEuler(new THREE.Euler(0, mouseState.yaw, 0));
    camera.position.addScaledVector(move, speed * delta);
  }
}
