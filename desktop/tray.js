// System tray icon: closing the window only hides it, and the app stays
// connected to the room; quitting happens through "Quit" here. Receives the
// Electron pieces as parameters so it can be tested without opening Electron.
// The image is desktop/tray.png, generated from client/public/brand.svg by
// `npm run icons`, so the tray matches the app icon instead of a separate
// monochrome drawing.

import { readFileSync } from "node:fs";
import { translate } from "./i18n.js";

/**
 * Creates the icon with the "Open Vértice" / "Quit" menu. `show` brings the
 * window back; `quit` actually quits the app.
 */
export function createTray({
  Tray,
  Menu,
  nativeImage,
  show,
  quit,
  language,
}) {
  const image = nativeImage.createFromBuffer(
    readFileSync(new URL("./tray.png", import.meta.url)),
  );
  const tray = new Tray(image);
  tray.setToolTip("Vértice");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: translate("tray.open", {}, language), click: () => show() },
      { label: translate("tray.quit", {}, language), click: () => quit() },
    ]),
  );
  tray.on("click", () => show());
  return tray;
}
