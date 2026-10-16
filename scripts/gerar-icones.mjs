// Gera os ícones do app a partir do desenho em desktop/icone.js:
// - build/icons/NxN.png, um por tamanho, para o .deb e o AppImage — cada um
//   desenhado no próprio tamanho, nítido na barra de tarefas (16, 24, 32 px);
// - build/icon.png (512×512), para o instalador do Windows.
// Rodar de novo só se o símbolo mudar: `pnpm icones`.
import { app, nativeImage } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { desenharIcone } from "../desktop/icone.js";

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const TAMANHOS = [16, 24, 32, 48, 64, 128, 256, 512];

const png = (tamanho) =>
  nativeImage
    .createFromBitmap(desenharIcone(tamanho, { fundo: true }), { width: tamanho, height: tamanho })
    .toPNG();

app.whenReady().then(() => {
  const pasta = join(raiz, "build", "icons");
  mkdirSync(pasta, { recursive: true });
  for (const tamanho of TAMANHOS) writeFileSync(join(pasta, `${tamanho}x${tamanho}.png`), png(tamanho));
  writeFileSync(join(raiz, "build", "icon.png"), png(512));
  console.log(`ícones salvos em ${pasta} e build/icon.png`);
  app.exit(0);
});
