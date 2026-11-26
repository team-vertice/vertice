// Vértice's own notification (Steam style): small windows stacked in the bottom-right corner
// of the screen. Pure math, no Electron, for testing.

export const MAX_STACK = 4;
const MARGIN = 16;
const SPACING = 10;

/**
 * Where to place the notification with index `indice` (0 is the newest, at the bottom).
 * `area` is the monitor's usable area (without the taskbar), in screen coordinates.
 */
export function stackPosition({ index, area, width, height }) {
  const x = area.x + area.width - width - MARGIN;
  const y = area.y + area.height - MARGIN - (index + 1) * height - index * SPACING;
  return { x, y };
}
