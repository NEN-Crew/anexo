import RAPIER from "@dimforge/rapier3d-compat";
import * as Scenes from '@/scenes';

export const createMarkerBody = (world: RAPIER.World) => {
  const markerBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
      .setTranslation(
        Scenes.PlayerMarker.POSITION.x, 
        Scenes.PlayerMarker.POSITION.y, 
        Scenes.PlayerMarker.POSITION.z
      )
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(
      Scenes.PlayerMarker.WIDTH / 2, 
      Scenes.PlayerMarker.HEIGHT / 2, 
      Scenes.PlayerMarker.DEPTH / 2
    ),
    markerBody
  );
}
