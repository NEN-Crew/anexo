import type { IMouseState } from "@/types";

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
