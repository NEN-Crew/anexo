import RAPIER from "@dimforge/rapier3d-compat";

export const createFloorBody = (world: RAPIER.World) => {
  const floorBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(50, 0.1, 50),
    floorBody
  );
}
