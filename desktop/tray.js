// System tray icon: closing the window only hides it, and the app stays
// connected to the room; quitting happens through "Quit" here. Receives the
// Electron pieces as parameters so it can be tested without opening Electron.

import { drawIcon } from "./icon.js";
import { translate } from "./i18n.js";

const ICON_SIZE = 64;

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
  const image = nativeImage.createFromBitmap(drawIcon(ICON_SIZE), {
    width: ICON_SIZE,
    height: ICON_SIZE,
  });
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
