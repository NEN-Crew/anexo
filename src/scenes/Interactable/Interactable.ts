import * as THREE from 'three';
import type { IAABB, IExhibitInfo, IInteractable } from '@/types';
import type { Model } from '@/models';
import { loadModel } from '../modelCache';

const DEFAULT_INTERACTION_RANGE = 2.5;
const DEFAULT_COLLISION_WIDTH = 1;
const DEFAULT_COLLISION_DEPTH = 1;

export interface IInteractableConfig {
  model: Model;
  position: { x: number; z: number };
  targetHeight: number;
  exhibitInfo: IExhibitInfo;
  interactionRange?: number;
  collisionSize?: { width: number; depth: number };
}

/**
 * Generic interactable 3D exhibit.
 *
 * Loads a GLB model (Draco-compressed or not) at runtime, normalizes it to
 * `targetHeight`, places it at `position`, applies the optional rotation
 * from `exhibitInfo.rotation`, and exposes interaction (range check) and
 * collision (AABB) for the rest of the scene to consume.
 *
 * Adds itself to the scene immediately so the scene graph is stable; the
 * mesh pops in once the GLB resolves.
 *
 * Model loading is routed through `modelCache` so the same GLB can be
 * reused by the menu preview without a second download.
 */
export class Interactable extends THREE.Group implements IInteractable {
  exhibitInfo: IExhibitInfo;
  readonly interactionRange: number;

  private collisionWidth: number;
  private collisionDepth: number;
  private targetHeight: number;
  private loaded = false;
  private box: THREE.Box3;
  private center: THREE.Vector3;

  constructor(config: IInteractableConfig) {
    super();

    this.exhibitInfo = config.exhibitInfo;
    this.targetHeight = config.targetHeight;
    this.interactionRange = config.interactionRange ?? DEFAULT_INTERACTION_RANGE;
    this.collisionWidth = config.collisionSize?.width ?? DEFAULT_COLLISION_WIDTH;
    this.collisionDepth = config.collisionSize?.depth ?? DEFAULT_COLLISION_DEPTH;

    this.position.set(config.position.x, 0, config.position.z);

    const aabb = this.getAABB();
    this.box = new THREE.Box3(
      new THREE.Vector3(aabb.minX, aabb.minY, aabb.minZ),
      new THREE.Vector3(aabb.maxX, aabb.maxY, aabb.maxZ),
    );
    this.center = new THREE.Vector3();
    this.box.getCenter(this.center);

    this.load(config.model);
  }

  private async load(modelUrl: string) {
    try {
      const gltf = await loadModel(modelUrl);

      // Clone so this Interactable owns its own scene graph copy.
      // Geometry/materials/textures stay shared with the cache and any
      // other consumer (e.g. the menu preview).
      const model = gltf.scene.clone(true);

      if (this.exhibitInfo.rotation) {
        model.setRotationFromMatrix(this.exhibitInfo.rotation);
      }
      model.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);

      const scale = this.targetHeight / size.y;
      model.scale.setScalar(scale);

      model.position.x = -center.x * scale;
      model.position.z = -center.z * scale;
      model.position.y = -box.min.y * scale;

      this.add(model);
      this.loaded = true;
    } catch (err) {
      console.error(`Failed to load model "${modelUrl}":`, err);
    }
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  getAABB(): IAABB {
    return {
      minX: this.position.x - this.collisionWidth / 2,
      maxX: this.position.x + this.collisionWidth / 2,
      minZ: this.position.z - this.collisionDepth / 2,
      maxZ: this.position.z + this.collisionDepth / 2,
      minY: 0,
      maxY: this.targetHeight,
    };
  }

  getBox(): THREE.Box3 {
    return this.box;
  }

  getCenter(): THREE.Vector3 {
    return this.center;
  }

  isPlayerNear(playerPosition: { x: number; z: number }): boolean {
    const dx = playerPosition.x - this.position.x;
    const dz = playerPosition.z - this.position.z;
    return dx * dx + dz * dz <= this.interactionRange * this.interactionRange;
  }
};