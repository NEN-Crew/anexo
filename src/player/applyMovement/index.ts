import * as Collisions from '@/collisions';
import { CAMERA_HEIGHT, PLAYER_RADIUS } from '@/constants';
import type { IAABB, IMouseState } from '@/types';
import * as THREE from 'three';

/**
 * Per-frame player update. Applies yaw/pitch from `mouseState` to the camera,
 * builds a horizontal direction from WASD, rotates it by yaw so input is
 * camera-relative, scales by `speed * delta`, and writes the collision-resolved
 * XZ position back onto the camera. Y is untouched.
 *
 * @param camera     The player camera; mutated in place.
 * @param delta      Frame time in seconds.
 * @param keys       Map of KeyboardEvent.code to pressed state.
 * @param mouseState Current yaw and pitch in radians.
 * @param speed      Movement speed in world units per second.
 * @param obstacles  AABBs that block movement.
 */
export const applyMovement = (
  camera: THREE.PerspectiveCamera,
  delta: number,
  keys: Record<string, boolean>,
  mouseState: IMouseState,
  speed: number,
  obstacles: IAABB[],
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

  // compute intended XZ position, then ask the collision system for a safe one
  const horizontalMove = direction.multiplyScalar(speed * delta);
  const current = { x: camera.position.x, z: camera.position.z };
  const intended = { x: current.x + horizontalMove.x, z: current.z + horizontalMove.z };
  const resolved = Collisions.resolveMovement(
    current,
    intended,
    obstacles,
    PLAYER_RADIUS,
    0,
    CAMERA_HEIGHT,
  );

  camera.position.x = resolved.x;
  camera.position.z = resolved.z;
};