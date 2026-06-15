import type { IMouseState } from "@/types";

/**
 * Wires mouse-look input. Listens for `mousemove` and, while pointer lock is
 * held on `mount`, accumulates yaw and pitch deltas into `mouseState`. Pitch
 * is clamped to ±π/2.5 to prevent the camera from flipping over.
 *
 * @param mount       Element that must own the pointer lock for input to apply.
 * @param mouseState  Mutated in place with the new yaw/pitch each frame.
 * @returns Cleanup function that removes the `mousemove` listener.
 */
export const createMouseControl = (
  mount: HTMLDivElement,
  mouseState: IMouseState
) => {
  const onMouseMove = (e: MouseEvent) => {
    if (document.pointerLockElement !== mount) return;

    mouseState.yaw -= e.movementX * 0.002;
    mouseState.pitch -= e.movementY * 0.002;
    mouseState.pitch = Math.max(-Math.PI / 2.5, Math.min(Math.PI / 2.5, mouseState.pitch));
  };
  document.addEventListener('mousemove', onMouseMove);

  return () => document.removeEventListener('mousemove', onMouseMove);
}