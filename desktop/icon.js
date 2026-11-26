// The app symbol (the CSS .brand-mark) drawn in pixels: used by the tray
// (without background) and by the window and package icon (with background). Drawing here
// avoids depending on an image editor — `pnpm icones` regenerates build/icon.png.
//
// In a 27-unit box: a 2-thick ring and three bars 3
// wide, 2 apart, with heights 10, 15 and 7, all rotated 12° to the left.
const BOX = 27;
const CENTER = BOX / 2;
const RING = { outer: 13.5, inner: 11.5 };
const BARS = [
  { x: 7, height: 10 },
  { x: 12, height: 15 },
  { x: 17, height: 7 },
];
const BAR_WIDTH = 3;
const ROTATION = (12 * Math.PI) / 180;
const LIME = { r: 0xc7, g: 0xf2, b: 0x77 };
// The app background color: the symbol alone disappears in light menus.
const BACKGROUND = { r: 0x10, g: 0x13, b: 0x12 };
// With a background, the symbol takes up this fraction of the square; the corner rounds by as much.
const SYMBOL_ON_BACKGROUND = 0.72;
const CORNER_RADIUS = 0.22;
// Samples per axis inside each pixel: smooth edges without a graphics library.
const SAMPLES = 4;

function insideBar(x, y) {
  const radius = BAR_WIDTH / 2;
  for (const bar of BARS) {
    const cx = bar.x + radius;
    if (Math.abs(x - cx) > radius) continue;
    // Pill: rectangle with rounded ends.
    const top = CENTER - bar.height / 2 + radius;
    const bottom = CENTER + bar.height / 2 - radius;
    const dy = y < top ? top - y : y > bottom ? y - bottom : 0;
    if ((x - cx) ** 2 + dy ** 2 <= radius ** 2) return true;
  }
  return false;
}

/** (x, y) in units of the 27 box. */
function insideSymbol(x, y) {
  const dx = x - CENTER;
  const dy = y - CENTER;
  const distance = Math.hypot(dx, dy);
  if (distance >= RING.inner && distance <= RING.outer) return true;
  // Undo the CSS rotation to test against the original drawing.
  const gx = CENTER + dx * Math.cos(ROTATION) - dy * Math.sin(ROTATION);
  const gy = CENTER + dx * Math.sin(ROTATION) + dy * Math.cos(ROTATION);
  return insideBar(gx, gy);
}

/** (x, y) from 0 to 1 across the whole square. */
function insideSquare(x, y) {
  const r = CORNER_RADIUS;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/**
 * BGRA bitmap of side `tamanho`, premultiplied alpha (as Chromium and
 * nativeImage expect). `fundo` puts the dark square behind the symbol.
 */
export function drawIcon(size, { background = false } = {}) {
  const bitmap = Buffer.alloc(size * size * 4);
  // With a background, the symbol shrinks and centers inside the square.
  const side = background ? SYMBOL_ON_BACKGROUND : 1;
  const margin = (1 - side) / 2;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let symbol = 0;
      let square = 0;
      for (let sy = 0; sy < SAMPLES; sy++)
        for (let sx = 0; sx < SAMPLES; sx++) {
          const u = (px + (sx + 0.5) / SAMPLES) / size;
          const v = (py + (sy + 0.5) / SAMPLES) / size;
          if (background && insideSquare(u, v)) square++;
          if (insideSymbol(((u - margin) / side) * BOX, ((v - margin) / side) * BOX)) symbol++;
        }
      const total = SAMPLES ** 2;
      const symbolAlpha = symbol / total;
      const backgroundAlpha = background ? square / total : 0;
      // Symbol over the background ("over" operation, already premultiplied).
      const alpha = symbolAlpha + backgroundAlpha * (1 - symbolAlpha);
      const channel = (c) => Math.round(LIME[c] * symbolAlpha + BACKGROUND[c] * backgroundAlpha * (1 - symbolAlpha));
      const i = (py * size + px) * 4;
      bitmap[i] = channel("b");
      bitmap[i + 1] = channel("g");
      bitmap[i + 2] = channel("r");
      bitmap[i + 3] = Math.round(255 * alpha);
    }
  }
  return bitmap;
}
