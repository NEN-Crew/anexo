/**
 * The render loop starts via requestAnimationFrame:
 *    - delta is calculated from the time between frames
 *    - applyMovement updates camera rotation and position
 *    - renderer draws the current frame
 *    - loop schedules itself again for the next frame
 */

import { useEffect, useRef, useState } from 'react';
import './App.css'

import * as THREE from 'three';
import { createGrid } from './scenes/createGrid';
import type { IMouseState } from './types';
import * as Controls from './controls';

const App = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [titleVisible, setTitleVisible] = useState(true);
  const gameStartedRef = useRef(false);

  const handleTitleClick = () => {
    console.log(gameStartedRef);
    if (gameStartedRef.current) return;

    const titleScreen = document.getElementById('title-screen');
    if (!titleScreen) return;

    titleScreen.classList.add('fade-out');

    titleScreen.addEventListener('transitionend', () => {
      setTitleVisible(false);
      gameStartedRef.current = true;
      mountRef.current?.requestPointerLock();
    }, { once: true });
  }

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

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
    window.addEventListener('resize', onResize);

    const mouseState: IMouseState = {
      yaw: 0,
      pitch: 0,
    };
    const keys: Record<string, boolean> = {};
    const speed = 5;

    const cleanupMouse = Controls.createMouseControl(mount, mouseState);
    const cleanupKeyboard = Controls.createKeyboardControl(keys);

    let prevTime = performance.now();
    let animId: number;

    const animate = () => {
      // schedules itself to run again next frame
      animId = requestAnimationFrame(animate);

      const now = performance.now();
      const delta = (now - prevTime) / 1000;
      prevTime = now;

      if (gameStartedRef.current) {
        Controls.applyMovement(
          camera,
          delta,
          keys,
          mouseState,
          speed
        );
      }

      // draws the current frame
      renderer.render(scene, camera);
    };

    // schedules next animation and renders the next frame
    animate();

    return () => {
      cancelAnimationFrame(animId);

      window.removeEventListener('resize', onResize);
      cleanupMouse();
      cleanupKeyboard();

      mount.removeChild(renderer.domElement);
      renderer.dispose();
    }
  }, []);

  return (
    <>
      <div ref={mountRef} style={{ width: '100vw', height: '100vh', overflow: 'hidden' }} />
      {titleVisible && (
        <div id="title-screen" onClick={handleTitleClick}>
          <span className="title">Anexo</span>
          <span className="subtitle">Click to start</span>
        </div>
      )}
    </>
  );
}

export default App;
