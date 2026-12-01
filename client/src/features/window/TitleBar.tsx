import "./TitleBar.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useCall } from "@/stores/call";
import { version } from "../../../../package.json";

/**
 * The window glyphs, drawn in line with the other app icons.
 */
function WindowGlyph({ type }: { type: "minimize" | "maximize" | "restore" }) {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      {type === "minimize" && <path d="M2 6.5h8" stroke="currentColor" strokeWidth="1.3" />}
      {type === "maximize" && (
        <rect x="2" y="2" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      )}
      {type === "restore" && (
        <>
          <rect x="2" y="4" width="6" height="6" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M4.5 2.6h4a1.4 1.4 0 0 1 1.4 1.4v4" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </>
      )}
    </svg>
  );
}

/**
 * The top bar of the desktop window, in place of the system frame: the
 * app name and room name, and window buttons. Dragging moves the window
 * (-webkit-app-region at CSS); double click maximizes. In browser and macOS
 * (native frame) there is no window bridge, and it does not appear.
 */
export function TitleBar() {
  const { t } = useTranslation();
  const bridge = getDesktopBridge();
  const appWindow = bridge?.janela ?? null;
  const appVersion = bridge?.appVersion ?? version;
  const room = useCall((state) => state.room);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!appWindow) return;
    // The rest of the app drops the size of the bar (--top-of-window at CSS).
    document.body.classList.add("with-titlebar");
    void appWindow.maximizada().then(setMaximized);
    const stop = appWindow.aoMudarMaximizada(setMaximized);
    return () => {
      stop();
      document.body.classList.remove("with-titlebar");
    };
  }, [appWindow]);

  if (!appWindow) return null;
  return (
    <header className="titlebar" data-testid="title-bar">
      <div
        className="titlebar-drag"
        data-testid="title-bar-drag"
        onDoubleClick={() => appWindow.alternarMaximizar()}
      >
        <span className="brand-mark titlebar-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className="titlebar-app">Vértice</span>
        <span className="titlebar-version" data-testid="version-title">
          v{appVersion}
        </span>
        {room && (
          <>
            <span className="titlebar-sep" aria-hidden="true">
              /
            </span>
            <span className="titlebar-room" data-testid="room-window-title">
              {room.roomName}
            </span>
          </>
        )}
      </div>
      <div className="titlebar-controls">
        <button
          type="button"
          className="titlebar-button"
          aria-label={t("window.minimize")}
          title={t("window.minimize")}
          onClick={() => appWindow.minimizar()}
        >
          <WindowGlyph type="minimize" />
        </button>
        <button
          type="button"
          className="titlebar-button"
          aria-label={
            maximized ? t("window.restore") : t("window.maximize")
          }
          title={maximized ? t("window.restore") : t("window.maximize")}
          onClick={() => appWindow.alternarMaximizar()}
        >
          <WindowGlyph type={maximized ? "restore" : "maximize"} />
        </button>
        <button
          type="button"
          className="titlebar-button is-close"
          aria-label={t("window.close")}
          title={t("window.closeTitle")}
          onClick={() => appWindow.fechar()}
        >
          <Icon name="close" size={14} />
        </button>
      </div>
    </header>
  );
}
