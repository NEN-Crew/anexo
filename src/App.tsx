import { useEffect, useRef } from 'react';
import './App.css'

import * as THREE from 'three';
import { createGrid } from './scenes/createGrid';
import type { IMouseState } from './types';
import * as Controls from './controls';

const App = () => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff); 

    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 1.7, 0);

    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(window.innerWidth, window.innerHeight);
    mount.appendChild(renderer.domElement);

    createGrid(scene);
    
    mount.addEventListener('click', () => mount.requestPointerLock());

    const mouseState: IMouseState = {
      yaw: 0,
      pitch: 0,
    };
    const keys: Record<string, boolean> = {};
    const speed = 5;

    const onMouseMove = Controls.createMouseControl(mount, mouseState);
    const { onKeyDown, onKeyUp } = Controls.createKeyboardControl(keys);

    let prevTime = performance.now();
    let animId: number;

    const animate = () => {
      // schedules itself to run again next frame
      animId = requestAnimationFrame(animate);

      const now = performance.now();
      const delta = (now - prevTime) / 1000;
      prevTime = now;

      camera.rotation.order = 'YXZ';
      camera.rotation.y = mouseState.yaw;
      camera.rotation.x = mouseState.pitch;

      const direction = new THREE.Vector3();
      if (keys['KeyW']) direction.z -= 1;
      if (keys['KeyS']) direction.z += 1;
      if (keys['KeyA']) direction.x -= 1;
      if (keys['KeyD']) direction.x += 1;
      direction.normalize();

      if (direction.length() > 0) {
        const move = direction.applyEuler(new THREE.Euler(0, mouseState.yaw, 0));
        camera.position.addScaledVector(move, speed * delta);
      }

      // draws the current frame
      renderer.render(scene, camera);
    };

    // schedules next animation and renders the next frame
    animate();

    return () => {
      cancelAnimationFrame(animId);

      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);

      mount.removeChild(renderer.domElement);
      renderer.dispose();
    }
  }, []);

  return (
    <div ref={mountRef} style={{ width: '100vw', height: '100vh', overflow: 'hidden' }} />
  );
}

export default App;
