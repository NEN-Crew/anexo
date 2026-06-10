import { useEffect, useRef } from 'react';
import nipplejs from 'nipplejs';

interface Props {
  keysRef: React.RefObject<Record<string, boolean>>;
}

const MOVEMENT_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;

const clearMovementKeys = (keys: Record<string, boolean>) => {
  for (const key of MOVEMENT_KEYS) keys[key] = false;
};

/**
 * Virtual joystick for touch devices. Renders an invisible zone over the
 * left half of the screen; tapping anywhere inside it spawns a nipplejs
 * joystick at that point ("dynamic" mode), which follows the player's thumb.
 *
 * Movement is translated into WASD key state on the shared `keys` object
 * held by `keysRef`, so `applyMovement` keeps reading exactly the same input
 * shape it did before. The object identity is stable across renders, so
 * capturing it once inside the effect is safe.
 */
export const MobileJoystick = ({ keysRef }: Props) => {
  const zoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const zone = zoneRef.current;
    const keys = keysRef.current;
    if (!zone || !keys) return;

    const manager = nipplejs.create({
      zone,
      mode: 'dynamic',
      color: 'rgba(0, 0, 0, 0.5)',
      size: 120,
    });

    manager.on('move', (evt) => {
      // nipplejs angle convention: 0 = right, 90 = up, 180 = left,
      // 270 = down (counter-clockwise from positive x-axis, standard math
      // convention)
      const a = evt.data.angle.degree;

      keys.KeyW = a >= 22.5 && a < 157.5;
      keys.KeyA = a >= 112.5 && a < 247.5;
      keys.KeyS = a >= 202.5 && a < 337.5;
      keys.KeyD = a < 67.5 || a >= 292.5;
    });

    manager.on('end', () => {
      clearMovementKeys(keys);
    });

    return () => {
      manager.destroy();
      // clear keys in case 'end' didn't fire before destroy
      clearMovementKeys(keys);
    };
  }, [keysRef]);

  return (
    <div
      ref={zoneRef}
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        width: '50%',
        height: '100%',
        touchAction: 'none',
        zIndex: 8,
      }}
    />
  );
};