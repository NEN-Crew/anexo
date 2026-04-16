import RAPIER from "@dimforge/rapier3d-compat";
import { CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS, PLAYER_SPAWN_Y } from "./constants";

export const createPlayerBody = (
  world: RAPIER.World,
): {
  playerBody: RAPIER.RigidBody,
  controller: RAPIER.KinematicCharacterController,
} => {
  const playerBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(0, PLAYER_SPAWN_Y, 0)
  );
  world.createCollider(
    RAPIER.ColliderDesc.capsule(CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS),
    playerBody
  );

  const controller = world.createCharacterController(0.01);
  controller.enableAutostep(0.5, 0.2, true);
  controller.enableSnapToGround(0.3);
  controller.setApplyImpulsesToDynamicBodies(true);

  return { playerBody, controller };
}
