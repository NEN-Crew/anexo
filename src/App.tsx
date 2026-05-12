/**
 * The render loop starts via requestAnimationFrame:
 *    - delta is calculated from the time between frames
 *    - applyMovement updates the camera rotation (mouse look) and position (WASD)
 *    - a raycast from the camera checks which interactable the player is
 *      looking at (within range) to toggle canInteract
 *    - renderer draws the current frame, unless the menu is open (the menu
 *      runs its own render loop for the model preview, and the main scene
 *      is paused so we're not double-rendering)
 *    - loop schedules itself again for the next frame
 */

import { useEffect, useRef, useState } from 'react';
import './App.css'

import * as THREE from 'three';
import * as Components from './components';
import * as Input from './input';
import * as Player from './player';
import * as Scenes from './scenes';
import type { IExhibitInfo, IMouseState } from './types';
import { CAMERA_HEIGHT } from './constants';

type ScreenState = 'title' | 'paused' | 'playing' | 'interacting';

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
  camera.position.set(0, CAMERA_HEIGHT, 0);

  const renderer = new THREE.WebGLRenderer();
  renderer.setSize(window.innerWidth, window.innerHeight);
  mount.appendChild(renderer.domElement);

  return { scene, camera, renderer };
};

const App = () => {
  const [pressedKeys, setPressedKeys] = useState<Set<WASDKey>>(new Set());
  const [screenState, setScreenState] = useState<ScreenState>('title');
  const [showWASD, setShowWASD] = useState(false);
  const [canInteract, setCanInteract] = useState(false);
  const [activeExhibitInfo, setActiveExhibitInfo] = useState<IExhibitInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const gameStartedRef = useRef(false);
  const mountRef = useRef<HTMLDivElement>(null);
  const pressedKeysRef = useRef<Set<WASDKey>>(new Set());
  const canInteractRef = useRef(false);
  const activeExhibitInfoRef = useRef<IExhibitInfo | null>(null);
  const menuOpenRef = useRef(false);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
  }, [menuOpen]);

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
        if (screenState !== 'title' && screenState !== 'interacting') { 
          setScreenState('paused');
        }
      }
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    return () => document.removeEventListener('pointerlockchange', onPointerLockChange);
  }, [screenState]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyE') return;

      if (screenState === 'playing' && canInteractRef.current) {
        setActiveExhibitInfo(activeExhibitInfoRef.current);
        setMenuOpen(true);
        document.exitPointerLock();
        setScreenState('interacting');
      } else if (screenState === 'interacting') {
        setMenuOpen(false);
        setScreenState('playing');
        mountRef.current?.requestPointerLock();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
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

    const { scene, renderer, camera } = createRenderer(mount);
    
    const { buddha } = Scenes.createInteractables();
    const interactables = [buddha];
    const { group, obstacles: wallObstacles, spawnPoint } = Scenes.createBuildings();
    
    const obstacles = [...wallObstacles, ...interactables.map(i => i.getAABB())];

    scene.add(group);
    for (const item of interactables) scene.add(item);

    camera.position.copy(spawnPoint);
    
    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);
    
    const mouseState: IMouseState = { yaw: 0, pitch: 0 };
    const keys: Record<string, boolean> = {};
    const speed = 7;
    
    const cleanupMouse = Input.createMouseControl(mount, mouseState);
    const cleanupKeyboard = Input.createKeyboardControl(keys);
    
    const raycaster = new THREE.Raycaster();
    const forward = new THREE.Vector3();

    let animId: number;
    let prevTime = performance.now();

    const animate = () => {
      // creates an animation loop
      animId = requestAnimationFrame(animate);

      const now = performance.now();
      const delta = (now - prevTime) / 1000;
      prevTime = now;

      // Skip the entire frame while the menu is open: the player can't
      // move (pointer lock is released), nothing in the scene animates,
      // and the menu's own model preview has its own render loop. No
      // sense rendering twice.
      if (menuOpenRef.current) return;

      if (gameStartedRef.current) {
        Player.applyMovement(camera, delta, keys, mouseState, speed, obstacles);

        camera.getWorldDirection(forward);
        raycaster.set(camera.position, forward);
        
        // find the closest interactable
        let active: Scenes.Interactable | null = null;
        let closest = Infinity;
        for (const item of interactables) {
          if (!raycaster.ray.intersectsBox(item.getBox())) continue;
          const dist = camera.position.distanceTo(item.getCenter());
          if (dist > item.interactionRange) continue;
          if (dist < closest) {
            closest = dist;
            active = item;
          }
        }

        const isLookingAt = active !== null;
        if (isLookingAt !== canInteractRef.current) {
          canInteractRef.current = isLookingAt;
          setCanInteract(isLookingAt);
        }
        activeExhibitInfoRef.current = active?.exhibitInfo ?? null;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);

      window.removeEventListener('resize', onResize);
      cleanupMouse();
      cleanupKeyboard();
      
      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <>
      <div ref={mountRef} style={{ width: '100vw', height: '100vh', overflow: 'hidden' }} />

      {screenState !== 'playing' && screenState !== 'interacting' && (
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

      {screenState === 'playing' && (
        <div id="interaction-hint" className={canInteract ? 'visible' : ''}>
          Press E to interact with object
        </div>
      )}

      <Components.InteractionMenu
        exhibitInfo={activeExhibitInfo}
        open={menuOpen}
        onClose={() => {
          setMenuOpen(false);
          setScreenState('playing');
          mountRef.current?.requestPointerLock();
        }}
      />
    </>
  );
}

export default App;