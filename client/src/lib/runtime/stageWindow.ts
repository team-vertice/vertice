/**
 * Registry for the detached stage window.
 *
 * The stage can live in another document (its own window). Runtime effects that
 * act on what the person is actually seeing — like the "get attention" shake —
 * need to find that document without reaching into the window by name.
 */
let root: HTMLElement | null = null;

export function registerDetachedStageRoot(
  element: HTMLElement | null,
): void {
  root = element;
}

export function detachedStageRoot(): HTMLElement | null {
  return root && root.isConnected ? root : null;
}
