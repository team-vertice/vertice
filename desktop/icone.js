// O símbolo do app (o .brand-mark do CSS) desenhado em pixels: serve à bandeja
// (sem fundo) e ao ícone da janela e dos pacotes (com fundo). Desenhar aqui
// evita depender de editor de imagem — `pnpm icones` regera build/icon.png.
//
// Numa caixa de 27 unidades: anel de 2 de espessura e três barras de 3 de
// largura, 2 de vão, com 10, 15 e 7 de altura, tudo girado 12° para a esquerda.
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
// A cor de fundo do app: o símbolo sozinho some em menus claros.
const FUNDO = { r: 0x10, g: 0x13, b: 0x12 };
// Com fundo, o símbolo ocupa esta fração do quadrado; o canto arredonda tanto.
const SIMBOLO_NO_FUNDO = 0.72;
const RAIO_DO_CANTO = 0.22;
// Amostras por eixo dentro de cada pixel: borda suave sem biblioteca gráfica.
const AMOSTRAS = 4;

function dentroDaBarra(x, y) {
  const raio = LARGURA_DA_BARRA / 2;
  for (const barra of BARRAS) {
    const cx = barra.x + raio;
    if (Math.abs(x - cx) > raio) continue;
    // Pílula: retângulo com as pontas arredondadas.
    const topo = CENTRO - barra.altura / 2 + raio;
    const base = CENTRO + barra.altura / 2 - raio;
    const dy = y < topo ? topo - y : y > base ? y - base : 0;
    if ((x - cx) ** 2 + dy ** 2 <= raio ** 2) return true;
  }
  return false;
}

/** (x, y) em unidades da caixa de 27. */
function dentroDoSimbolo(x, y) {
  const dx = x - CENTRO;
  const dy = y - CENTRO;
  const distancia = Math.hypot(dx, dy);
  if (distancia >= ANEL.interno && distancia <= ANEL.externo) return true;
  // Desfaz o giro do CSS para testar no desenho original.
  const gx = CENTRO + dx * Math.cos(GIRO) - dy * Math.sin(GIRO);
  const gy = CENTRO + dx * Math.sin(GIRO) + dy * Math.cos(GIRO);
  return dentroDaBarra(gx, gy);
}

/** (x, y) de 0 a 1 no quadrado inteiro. */
function dentroDoQuadrado(x, y) {
  const r = RAIO_DO_CANTO;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/**
 * Bitmap BGRA de lado `tamanho`, alfa pré-multiplicado (como o Chromium e o
 * nativeImage esperam). `fundo` põe o quadrado escuro atrás do símbolo.
 */
export function desenharIcone(tamanho, { fundo = false } = {}) {
  const bitmap = Buffer.alloc(tamanho * tamanho * 4);
  // Com fundo, o símbolo encolhe e centraliza dentro do quadrado.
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
      // Símbolo por cima do fundo (operação "over", já pré-multiplicada).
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
