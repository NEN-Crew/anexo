import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { IPhysicsState } from '@/physics/types';
import { CAMERA_HEIGHT, GRAVITY } from '@/constants';

export const applyPhysics = (
  camera: THREE.PerspectiveCamera,
  delta: number,
  horizontalMove: THREE.Vector3,
  playerBody: RAPIER.RigidBody,
  controller: RAPIER.KinematicCharacterController,
  state: IPhysicsState,
): void => {
  // accumulate gravity
  state.velocityY += GRAVITY * delta;

  const movement = {
    x: horizontalMove.x,
    y: state.velocityY * delta,
    z: horizontalMove.z,
  };

  // correct movement against all colliders
  const collider = playerBody.collider(0);
  controller.computeColliderMovement(collider, movement);
  const corrected = controller.computedMovement();

  if (controller.computedGrounded()) {
    state.velocityY = 0;
  }

  // advance the body by the corrected delta
  const currentPos = playerBody.translation();
  playerBody.setNextKinematicTranslation({
    x: currentPos.x + corrected.x,
    y: currentPos.y + corrected.y,
    z: currentPos.z + corrected.z,
  });

  // sync camera to body origin
  const newPos = playerBody.translation();
  camera.position.set(newPos.x, newPos.y + CAMERA_HEIGHT, newPos.z);
};
