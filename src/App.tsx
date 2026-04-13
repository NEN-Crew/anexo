import { useEffect, useRef } from 'react';
import './App.css'

import * as THREE from 'three';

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

    // 100*100 squares grid
    const grid = new THREE.GridHelper(100, 100, 0x000000, 0x000000);
    scene.add(grid);

    let yaw = 0;
    let pitch = 0;

    mount.addEventListener('click', () => mount.requestPointerLock());

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== mount) return;

      yaw -= e.movementX * 0.002;
      pitch -= e.movementY * 0.002;
      pitch = Math.max(-Math.PI / 2.5, Math.min(Math.PI / 2.5, pitch));
    };
    document.addEventListener('mousemove', onMouseMove);

    const keys: Record<string, boolean> = {};
    const speed = 5;

    const onKeyDown = (e: KeyboardEvent) => { keys[e.code] = true };
    const onKeyUp = (e: KeyboardEvent) => { keys[e.code] = false };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);

    let prevTime = performance.now();
    let animId: number;

    const animate = () => {
      animId = requestAnimationFrame(animate);

      const now = performance.now();
      const delta = (now - prevTime) / 1000;
      prevTime = now;

      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;

      const direction = new THREE.Vector3();
      if (keys['KeyW']) direction.z -= 1;
      if (keys['KeyS']) direction.z += 1;
      if (keys['KeyA']) direction.x -= 1;
      if (keys['KeyD']) direction.x += 1;
      direction.normalize();

      if (direction.length() > 0) {
        const move = direction.applyEuler(new THREE.Euler(0, yaw, 0));
        camera.position.addScaledVector(move, speed * delta);
      }

      renderer.render(scene, camera);
    };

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
