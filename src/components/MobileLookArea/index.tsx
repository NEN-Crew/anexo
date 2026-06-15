import { useEffect, useRef } from 'react';
import type { IMouseState } from '@/types';

interface Props {
  mouseStateRef: React.RefObject<IMouseState>;
}

const SENSITIVITY = 0.005;
const PITCH_LIMIT = Math.PI / 2.5;

/**
 * Touch look control for mobile. Renders an invisible zone over the right
 * half of the screen; a single-finger drag inside it rotates the camera,
 * mirroring the desktop mouse look behavior.
 */
export const MobileLookArea = ({ mouseStateRef }: Props) => {
  const zoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const zone = zoneRef.current;
    const mouseState = mouseStateRef.current;
    if (!zone || !mouseState) return;

    let activeId: number | null = null;
    let lastX = 0;
    let lastY = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (activeId !== null) return;
      const touch = e.changedTouches[0];
      if (!touch) return;

      activeId = touch.identifier;
      lastX = touch.clientX;
      lastY = touch.clientY;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeId === null) return;

      // find our tracked touch among the active ones
      let touch: Touch | null = null;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === activeId) {
          touch = t;
          break;
        }
      }
      if (!touch) return;

      const dx = touch.clientX - lastX;
      const dy = touch.clientY - lastY;
      lastX = touch.clientX;
      lastY = touch.clientY;

      mouseState.yaw -= dx * SENSITIVITY;
      mouseState.pitch -= dy * SENSITIVITY;
      mouseState.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, mouseState.pitch));
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (activeId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeId) {
          activeId = null;
          return;
        }
      }
    };

    zone.addEventListener('touchstart', onTouchStart);
    zone.addEventListener('touchmove', onTouchMove);
    zone.addEventListener('touchend', onTouchEnd);
    zone.addEventListener('touchcancel', onTouchEnd);

    return () => {
      zone.removeEventListener('touchstart', onTouchStart);
      zone.removeEventListener('touchmove', onTouchMove);
      zone.removeEventListener('touchend', onTouchEnd);
      zone.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [mouseStateRef]);

  return (
    <div
      ref={zoneRef}
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        width: '50%',
        height: '100%',
        touchAction: 'none',
        zIndex: 8,
      }}
    />
  );
};