import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

/**
 * Module-level GLTF cache.
 *
 * Both the scene `Interactable` and the menu `ModelPreview` load models
 * through this cache so the GLB is only fetched and decoded once. The
 * Draco decoder is shared across all loads and never disposed; disposing
 * it would break subsequent cache misses.
 *
 * The cache stores promises (not resolved GLTFs) so concurrent callers
 * for the same URL share a single in-flight load.
 *
 * Consumers MUST clone (`gltf.scene.clone(true)`) before adding to a
 * scene graph. The cached GLTF itself is shared; never mutate it.
 */

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(DRACO_DECODER_PATH);

const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);

const cache = new Map<string, Promise<GLTF>>();

export const loadModel = (url: string): Promise<GLTF> => {
  const cached = cache.get(url);
  if (cached) return cached;

  const promise = new Promise<GLTF>((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });

  cache.set(url, promise);

  // If the load fails, drop it from the cache so a later retry can refetch.
  promise.catch(() => cache.delete(url));

  return promise;
};