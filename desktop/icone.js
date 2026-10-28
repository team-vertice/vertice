// The app symbol (the CSS .brand-mark) drawn in pixels: used by the tray
// (without background) and by the window and package icon (with background). Drawing here
// avoids depending on an image editor — `pnpm icones` regenerates build/icon.png.
//
// In a 27-unit box: a 2-thick ring and three bars 3
// wide, 2 apart, with heights 10, 15 and 7, all rotated 12° to the left.
const CAIXA = 27;
const CENTRO = CAIXA / 2;
const ANEL = { externo: 13.5, interno: 11.5 };
const BARRAS = [
  { x: 7, altura: 10 },
  { x: 12, altura: 15 },
  { x: 17, altura: 7 },
];
const LARGURA_DA_BARRA = 3;
const GIRO = (12 * Math.PI) / 180;
const LIMAO = { r: 0xc7, g: 0xf2, b: 0x77 };
// The app background color: the symbol alone disappears in light menus.
const FUNDO = { r: 0x10, g: 0x13, b: 0x12 };
// With a background, the symbol takes up this fraction of the square; the corner rounds by as much.
const SIMBOLO_NO_FUNDO = 0.72;
const RAIO_DO_CANTO = 0.22;
// Samples per axis inside each pixel: smooth edges without a graphics library.
const AMOSTRAS = 4;

function dentroDaBarra(x, y) {
  const raio = LARGURA_DA_BARRA / 2;
  for (const barra of BARRAS) {
    const cx = barra.x + raio;
    if (Math.abs(x - cx) > raio) continue;
    // Pill: rectangle with rounded ends.
    const topo = CENTRO - barra.altura / 2 + raio;
    const base = CENTRO + barra.altura / 2 - raio;
    const dy = y < topo ? topo - y : y > base ? y - base : 0;
    if ((x - cx) ** 2 + dy ** 2 <= raio ** 2) return true;
  }
  return false;
}

/** (x, y) in units of the 27 box. */
function dentroDoSimbolo(x, y) {
  const dx = x - CENTRO;
  const dy = y - CENTRO;
  const distancia = Math.hypot(dx, dy);
  if (distancia >= ANEL.interno && distancia <= ANEL.externo) return true;
  // Undo the CSS rotation to test against the original drawing.
  const gx = CENTRO + dx * Math.cos(GIRO) - dy * Math.sin(GIRO);
  const gy = CENTRO + dx * Math.sin(GIRO) + dy * Math.cos(GIRO);
  return dentroDaBarra(gx, gy);
}

/** (x, y) from 0 to 1 across the whole square. */
function dentroDoQuadrado(x, y) {
  const r = RAIO_DO_CANTO;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/**
 * BGRA bitmap of side `tamanho`, premultiplied alpha (as Chromium and
 * nativeImage expect). `fundo` puts the dark square behind the symbol.
 */
export function desenharIcone(tamanho, { fundo = false } = {}) {
  const bitmap = Buffer.alloc(tamanho * tamanho * 4);
  // With a background, the symbol shrinks and centers inside the square.
  const lado = fundo ? SIMBOLO_NO_FUNDO : 1;
  const margem = (1 - lado) / 2;
  for (let py = 0; py < tamanho; py++) {
    for (let px = 0; px < tamanho; px++) {
      let simbolo = 0;
      let quadrado = 0;
      for (let sy = 0; sy < AMOSTRAS; sy++)
        for (let sx = 0; sx < AMOSTRAS; sx++) {
          const u = (px + (sx + 0.5) / AMOSTRAS) / tamanho;
          const v = (py + (sy + 0.5) / AMOSTRAS) / tamanho;
          if (fundo && dentroDoQuadrado(u, v)) quadrado++;
          if (dentroDoSimbolo(((u - margem) / lado) * CAIXA, ((v - margem) / lado) * CAIXA)) simbolo++;
        }
      const total = AMOSTRAS ** 2;
      const aSimbolo = simbolo / total;
      const aFundo = fundo ? quadrado / total : 0;
      // Symbol over the background ("over" operation, already premultiplied).
      const alfa = aSimbolo + aFundo * (1 - aSimbolo);
      const canal = (c) => Math.round(LIMAO[c] * aSimbolo + FUNDO[c] * aFundo * (1 - aSimbolo));
      const i = (py * tamanho + px) * 4;
      bitmap[i] = canal("b");
      bitmap[i + 1] = canal("g");
      bitmap[i + 2] = canal("r");
      bitmap[i + 3] = Math.round(255 * alfa);
    }
  }
  return bitmap;
}
