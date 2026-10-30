// System tray icon: closing the window only hides it, and the app stays
// connected to the room; quitting happens through "Quit" here. Receives the
// Electron pieces as parameters so it can be tested without opening Electron.

import { desenharIcone } from "./icon.js";
import { traduzir } from "./i18n.js";

const TAMANHO_DO_ICONE = 64;

/**
 * Creates the icon with the "Open Vértice" / "Quit" menu. `mostrar` brings the
 * window back; `sair` actually quits the app.
 */
export function criarBandeja({
  Tray,
  Menu,
  nativeImage,
  mostrar: show,
  sair,
  idioma: language,
}) {
  const imagem = nativeImage.createFromBitmap(desenharIcone(TAMANHO_DO_ICONE), {
    width: TAMANHO_DO_ICONE,
    height: TAMANHO_DO_ICONE,
  });
  const bandeja = new Tray(imagem);
  bandeja.setToolTip("Vértice");
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: traduzir("tray.open", {}, language), click: () => show() },
      { label: traduzir("tray.quit", {}, language), click: () => sair() },
    ]),
  );
  bandeja.on("click", () => show());
  return bandeja;
}
