/**
 * Wires keyboard input. Listens for `keydown` / `keyup` on `document` and
 * mirrors each KeyboardEvent.code into `keys` as true/false. Consumers (e.g.
 * `applyMovement`) read from the same object on demand.
 *
 * @param keys  Mutated in place; each pressed key's `code` is set to true.
 * @returns Cleanup function that removes both listeners.
 */
export const createKeyboardControl = (
  keys: Record<string, boolean>
) => {
  const onKeyDown = (e: KeyboardEvent) => { keys[e.code] = true };
  const onKeyUp = (e: KeyboardEvent) => { keys[e.code] = false };

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);

  return () => {
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
  };
}