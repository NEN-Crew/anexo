import { Model } from "@/models";
import { Interactable } from "../Interactable";
import * as THREE from 'three';

/**
 * Builds the set of interactive exhibits placed in the world. Each entry is
 * an Interactable wrapping a model, its world placement, the radius within
 * which the player can trigger it, and the metadata shown in the exhibit
 * menu (title, artist, description, etc.).
 *
 * @returns A map of exhibit name to its Interactable.
 */
export const createInteractables = () => ({
  buddha: new Interactable({
    model: Model.Buddha,
    position: { x: 1, z: -3.5 },
    targetHeight: 1.5,
    interactionRange: 2,
    collisionSize: { width: 1.5, depth: 1 },
    exhibitInfo: {
      model: Model.Buddha,
      rotation: new THREE.Matrix4().makeBasis(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(0, 1, 0),
      ),
      title: 'Seated Buddha in Bhumisparsha Mudra',
      artist: 'Unknown artisan, Sukhothai workshop',
      year: 'c. 15th century',
      origin: 'Sukhothai, Northern Thailand',
      medium: 'Cast bronze with traces of gilding',
      dimensions: '0.6m × 0.4m × 0.4m',
      description:
        'A small devotional figure depicting the Buddha at the moment of ' +
        'enlightenment, his right hand reaching down to touch the earth in the ' +
        'bhumisparsha mudra, or "earth-witness" gesture. The elongated earlobes, ' +
        'flame-shaped ushnisha, and serene downcast gaze are hallmarks of the ' +
        'Sukhothai style, which sought to express compassion and inner stillness ' +
        'through idealized, almost weightless forms. Pieces of this scale were ' +
        'typically commissioned for private shrines or monastic cells rather ' +
        'than temple halls.',
    },
  }),
});