import type { IMouseState } from '@/types';
import * as THREE from 'three';

export const applyMovement = (
  camera: THREE.PerspectiveCamera,
  delta: number,
  keys: Record<string, boolean>,
  mouseState: IMouseState,
  speed: number,
) => {
  // apply mouse look
  camera.rotation.order = 'YXZ';
  camera.rotation.y = mouseState.yaw;
  camera.rotation.x = mouseState.pitch;

  // build horizontal movement intent from key input
  const direction = new THREE.Vector3();
  if (keys['KeyW']) direction.z -= 1;
  if (keys['KeyS']) direction.z += 1;
  if (keys['KeyA']) direction.x -= 1;
  if (keys['KeyD']) direction.x += 1;
  direction.normalize();

  // rotate the direction by yaw so movement is relative to where the player looks
  if (direction.length() > 0) {
    direction.applyEuler(new THREE.Euler(0, mouseState.yaw, 0));
  }

  // return the scaled movement vector - Y is left to the physics loop
  const horizontalMove = direction.multiplyScalar(speed * delta);
  camera.position.add(horizontalMove);
};
