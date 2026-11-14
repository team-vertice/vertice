/**
 * Registry for the detached stage window.
 *
 * The stage can live in another document (its own window). Runtime effects that
 * act on what the person is actually seeing — like the "get attention" shake —
 * need to find that document without reaching into the window by name.
 */
let raiz: HTMLElement | null = null;

export function registrarRaizDoPalcoDestacado(
  elemento: HTMLElement | null,
): void {
  raiz = elemento;
}

export function raizDoPalcoDestacado(): HTMLElement | null {
  return raiz && raiz.isConnected ? raiz : null;
}
