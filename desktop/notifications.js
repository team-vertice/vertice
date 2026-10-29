// Vértice's own notification (Steam style): small windows stacked in the bottom-right corner
// of the screen. Pure math, no Electron, for testing.

export const MAXIMO_NA_PILHA = 4;
const MARGEM = 16;
const ESPACAMENTO = 10;

/**
 * Where to place the notification with index `indice` (0 is the newest, at the bottom).
 * `area` is the monitor's usable area (without the taskbar), in screen coordinates.
 */
export function posicaoDaPilha({ indice, area, largura, altura }) {
  const x = area.x + area.largura - largura - MARGEM;
  const y = area.y + area.altura - MARGEM - (indice + 1) * altura - indice * ESPACAMENTO;
  return { x, y };
}
