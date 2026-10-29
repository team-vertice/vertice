// Generates app icons from the drawing on desktop/icone.js:
// - build/icons/NxN.png, one per size, for the.deb and the AppImage — each
// drawn to its own size, clear in the taskbar (16, 24, 32 px);
// - build/icon.png (512×512), for the Windows installer.
// Run again only if the symbol changes: `pnpm icones`.
import { app, nativeImage } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { desenharIcone } from "../desktop/icone.js";

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const TAMANHOS = [16, 24, 32, 48, 64, 128, 256, 512];

const png = (size) =>
  nativeImage
    .createFromBitmap(desenharIcone(size, { fundo: true }), { width: size, height: size })
    .toPNG();

app.whenReady().then(() => {
  const pasta = join(raiz, "build", "icons");
  mkdirSync(pasta, { recursive: true });
  for (const size of TAMANHOS) writeFileSync(join(pasta, `${size}x${size}.png`), png(size));
  writeFileSync(join(raiz, "build", "icon.png"), png(512));
  console.log(`ícones salvos em ${pasta} e build/icon.png`);
  app.exit(0);
});
