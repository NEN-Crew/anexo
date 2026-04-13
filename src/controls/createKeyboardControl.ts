export const createKeyboardControl = (
  keys: Record<string, boolean>
) => {
  const onKeyDown = (e: KeyboardEvent) => { keys[e.code] = true };
  const onKeyUp = (e: KeyboardEvent) => { keys[e.code] = false };

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);

  return { onKeyDown, onKeyUp };
}
