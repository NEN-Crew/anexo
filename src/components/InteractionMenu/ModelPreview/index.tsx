import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { IExhibitInfo } from '@/types';
import { loadModel } from '@/scenes/modelCache';

interface Props {
  exhibitInfo: IExhibitInfo;
  active: boolean;
}

/**
 * Renders a cloned copy of the exhibit's GLB inside the interaction menu
 * with mouse-drag orbit and scroll zoom.
 *
 * The model is loaded through `modelCache`, so this is a clone of the
 * same GLTF the scene `Interactable` uses. Geometry and materials are
 * shared in GPU memory; only the renderer, scene, camera, controls, and
 * the local cloned scene graph belong to this component.
 *
 * The exhibit's optional `rotation` is applied to the clone before
 * auto-fit so the preview shows the model in the same orientation the
 * player just saw in the scene, and OrbitControls' default +Y up axis
 * matches what the user perceives as up.
 *
 * The render loop only runs while `active` is true. When the menu closes,
 * the loop stops and the canvas freezes on its last frame.
 */
export const ModelPreview = ({ exhibitInfo, active }: Props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      35,
      container.clientWidth / container.clientHeight,
      0.1,
      100,
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(3, 5, 4);
    scene.add(key);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;

    let rafId: number | null = null;
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      // Pause the render loop when the menu is closed. The canvas keeps
      // its last frame (no flicker, no GPU work).
      if (!activeRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      controls.update();
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    loadModel(exhibitInfo.model)
      .then((gltf) => {
        if (disposed) return;

        const clone = gltf.scene.clone(true);

        // Apply the same rotation the scene Interactable uses, so the
        // model's world-up matches OrbitControls' +Y assumption.
        if (exhibitInfo.rotation) {
          clone.setRotationFromMatrix(exhibitInfo.rotation);
        }
        clone.updateMatrixWorld(true);

        scene.add(clone);

        // Auto-fit: place the camera so the model's bounding box fills
        // the frame with comfortable margin.
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        box.getSize(size);
        const center = new THREE.Vector3();
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z);
        const fov = camera.fov * (Math.PI / 180);
        const distance = (maxDim / 2) / Math.tan(fov / 2) * 1.8;

        camera.position.set(center.x, center.y, center.z + distance);
        camera.lookAt(center);

        controls.target.copy(center);
        controls.minDistance = distance * 0.5;
        controls.maxDistance = distance * 2;
        controls.update();

        tick();
      })
      .catch((err) => {
        console.error(`ModelPreview failed to load "${exhibitInfo.model}":`, err);
      });

    const onResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);

      controls.dispose();
      // Only dispose what this component owns. Geometry, materials and
      // textures are shared via the cache and MUST NOT be disposed here.
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [exhibitInfo]);

  return <div ref={containerRef} className="interaction-menu-preview-canvas" />;
};