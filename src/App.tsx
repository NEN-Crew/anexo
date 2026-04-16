/**
 * The render loop starts via requestAnimationFrame:
 *    - delta is calculated from the time between frames
 *    - applyMovement returns the desired horizontal movement vector
 *    - applyPhysics accumulates gravity, corrects movement via character controller,
 *      advances the player body, and syncs the camera
 *    - world.step() advances the physics simulation
 *    - renderer draws the current frame
 *    - loop schedules itself again for the next frame
 */

import { useEffect, useRef, useState } from 'react';
import './App.css'

import * as THREE from 'three';
import * as Bodies from './bodies';
import * as Controls from './controls';
import * as Scenes from './scenes';
import RAPIER from '@dimforge/rapier3d-compat';
import type { IMouseState } from './types';
import { applyPhysics, type IPhysicsState } from './physics';
import { CAMERA_HEIGHT, GRAVITY } from './constants';

type ScreenState = 'title' | 'paused' | 'playing';

const WASD_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;
type WASDKey = typeof WASD_KEYS[number];

const KEY_LABELS: Record<WASDKey, string> = {
  KeyW: 'W',
  KeyA: 'A',
  KeyS: 'S',
  KeyD: 'D',
};

const createRenderer = (mount: HTMLDivElement) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, Bodies.PlayerBody.PLAYER_SPAWN_Y + CAMERA_HEIGHT, 0);

  const renderer = new THREE.WebGLRenderer();
  renderer.setSize(window.innerWidth, window.innerHeight);
  mount.appendChild(renderer.domElement);

  return { scene, camera, renderer };
};

const App = () => {
  const [pressedKeys, setPressedKeys] = useState<Set<WASDKey>>(new Set());
  const [screenState, setScreenState] = useState<ScreenState>('title');
  const [showWASD, setShowWASD] = useState(false);

  const cleanupRef = useRef<(() => void) | null>(null);
  const gameStartedRef = useRef(false);
  const mountRef = useRef<HTMLDivElement>(null);
  const pressedKeysRef = useRef<Set<WASDKey>>(new Set());

  const handleClick = () => {
    const mount = mountRef.current;
    if (!mount) return;

    if (screenState === 'title') {
      const titleScreen = document.getElementById('title-screen');
      if (!titleScreen) return;

      titleScreen.classList.add('fade-out');

      titleScreen.addEventListener('transitionend', () => {
        mount.requestPointerLock();
        setShowWASD(true);
      }, { once: true });
    } else if (screenState === 'paused') {
      mount.requestPointerLock();
    }
  };

  useEffect(() => {
    const onPointerLockChange = () => {
      const mount = mountRef.current;
      if (!mount) return;

      if (document.pointerLockElement === mount) {
        gameStartedRef.current = true;
        setScreenState('playing');
      } else {
        gameStartedRef.current = false;
        if (screenState !== 'title') {
          setScreenState('paused');
        }
      }
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    return () => document.removeEventListener('pointerlockchange', onPointerLockChange);
  }, [screenState]);

  useEffect(() => {
    if (!showWASD) return;

    const wasdHud = document.getElementById('wasd-hud');
    if (wasdHud) {
      requestAnimationFrame(() => wasdHud.classList.add('visible'));
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.code as WASDKey;
      if (!WASD_KEYS.includes(key)) return;
      if (pressedKeysRef.current.has(key)) return;

      const next = new Set(pressedKeysRef.current);
      next.add(key);
      pressedKeysRef.current = next;
      setPressedKeys(new Set(next));

      if (next.size === WASD_KEYS.length) {
        setTimeout(() => {
          const hud = document.getElementById('wasd-hud');
          if (!hud) return;

          hud.classList.remove('visible');
          hud.classList.add('fade-out');
          hud.addEventListener('transitionend', () => {
            setShowWASD(false);
          }, { once: true });
        }, 1000);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showWASD]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let animId: number;

    (async () => {
      await RAPIER.init();

      const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });

      Bodies.FloorBody.createFloorBody(world);
      Bodies.MarkerBody.createMarkerBody(world);
      const { playerBody, controller } = Bodies.PlayerBody.createPlayerBody(world);

      const { scene, renderer, camera } = createRenderer(mount);

      Scenes.Grid.createGrid(scene);
      Scenes.PlayerMarker.createPlayerMarker(scene);

      const onResize = () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
      };
      window.addEventListener('resize', onResize);

      const physicsState: IPhysicsState = { velocityY: 0 };
      const mouseState: IMouseState = { yaw: 0, pitch: 0 };
      const keys: Record<string, boolean> = {};
      const speed = 5;

      const cleanupMouse = Controls.createMouseControl(mount, mouseState);
      const cleanupKeyboard = Controls.createKeyboardControl(keys);

      let prevTime = performance.now();

      const animate = () => {
        animId = requestAnimationFrame(animate);

        const now = performance.now();
        const delta = (now - prevTime) / 1000;
        prevTime = now;

        if (gameStartedRef.current) {
          const horizontalMove = Controls.applyMovement(camera, delta, keys, mouseState, speed);

          applyPhysics(
            camera,
            delta,
            horizontalMove,
            playerBody,
            controller,
            physicsState,
          );
        }

        world.step();
        renderer.render(scene, camera);
      };

      world.step();
      animate();

      cleanupRef.current = () => {
        cancelAnimationFrame(animId);

        window.removeEventListener('resize', onResize);
        cleanupMouse();
        cleanupKeyboard();
        
        if (mount.contains(renderer.domElement)) {
          mount.removeChild(renderer.domElement);
        }
        renderer.dispose();
      };
    })();

    return () => cleanupRef.current?.();
  }, []);

  return (
    <>
      <div ref={mountRef} style={{ width: '100vw', height: '100vh', overflow: 'hidden' }} />

      {screenState !== 'playing' && (
        <div
          id="title-screen"
          className={screenState === 'paused' ? 'paused' : ''}
          onClick={handleClick}
        >
          <span className="title">Anexo</span>
          {screenState === 'title' && (
            <span className="subtitle">Click to start</span>
          )}
        </div>
      )}

      {showWASD && (
        <div id="wasd-hud">
          <div className="wasd-row">
            <div className={`wasd-key${pressedKeys.has('KeyW') ? ' pressed' : ''}`}>W</div>
          </div>
          <div className="wasd-row">
            {(['KeyA', 'KeyS', 'KeyD'] as WASDKey[]).map(k => (
              <div key={k} className={`wasd-key${pressedKeys.has(k) ? ' pressed' : ''}`}>
                {KEY_LABELS[k]}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export default App;
