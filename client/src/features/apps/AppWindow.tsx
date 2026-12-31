import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { followPopupTheme } from "@/lib/theme/popup";
import { useApps } from "@/stores/apps";
import { AppPanel } from "./AppPanel";
import { appTitle, findCatalogApp } from "./catalog";

const WINDOW_NAME = "vertice-app";
const WINDOW_WIDTH = 1080;
const WINDOW_HEIGHT = 760;

/**
 * The joined app in its own window. Like the detached stage and chat, the
 * window is a blank page opened by the app itself and the panel is drawn in it
 * by portal: same React, same session, same connection. Closing the window
 * brings the app back into the room, where the stage takes its place again.
 */
declare global {
  interface Window {
    __verticePostTo?: (
      target: Window,
      message: unknown,
      transfer?: Transferable[],
    ) => boolean;
  }
}

export function AppWindow() {
  const { t } = useTranslation();
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const session = useApps(
    (state) =>
      state.sessions.find((item) => item.id === state.joinedId) ?? null,
  );
  const catalog = useApps((state) => state.catalog);
  const officialCatalog = useApps((state) => state.officialCatalog);
  const app = session
    ? findCatalogApp(session.appId, catalog, officialCatalog)
    : null;
  const appName = app ? appTitle(app, t) : "";

  useEffect(() => {
    const { attachApp } = useApps.getState();
    const helperUrl = new URL("app-window.html", document.baseURI).href;
    const popup = window.open(
      helperUrl,
      WINDOW_NAME,
      `popup,width=${WINDOW_WIDTH},height=${WINDOW_HEIGHT}`,
    );
    if (!popup) {
      attachApp();
      return;
    }
    const appWindow = popup;

    let cancelled = false;
    let readyTimer: number | null = null;
    let stopTheme: (() => void) | null = null;
    let onClose: (() => void) | null = null;
    const checkReady = () => {
      if (cancelled) return;
      if (appWindow.closed) {
        stopWaiting();
        attachApp();
        return;
      }
      try {
        const pageUrl = appWindow.location.href.split(/[?#]/)[0];
        if (pageUrl !== helperUrl || appWindow.document.readyState !== "complete")
          return;
        if (typeof appWindow.__verticePostTo !== "function") return;
      } catch {
        return;
      }
      stopWaiting();
      setup();
    };
    const stopWaiting = () => {
      appWindow.removeEventListener("load", checkReady);
      if (readyTimer !== null) {
        window.clearInterval(readyTimer);
        readyTimer = null;
      }
    };
    const setup = () => {
      if (cancelled) return;
      const doc = appWindow.document;
      doc.title = "Vértice";
      stopTheme = followPopupTheme(doc);
      doc.body.className = "app-window";
      const root = doc.createElement("div");
      root.className = "app-window-root";
      doc.body.replaceChildren();
      const background = document.querySelector(".app-background");
      if (background) doc.body.append(background.cloneNode(true));
      doc.body.append(root);
      setTarget(root);
      appWindow.focus();

      // Closing the window (using the system's X) brings the app back to the room.
      onClose = () => useApps.getState().attachApp();
      appWindow.addEventListener("pagehide", onClose);
    };
    appWindow.addEventListener("load", checkReady);
    readyTimer = window.setInterval(checkReady, 50);

    return () => {
      cancelled = true;
      stopWaiting();
      if (onClose) appWindow.removeEventListener("pagehide", onClose);
      stopTheme?.();
      setTarget(null);
      if (!appWindow.closed) appWindow.close();
    };
  }, []);

  useEffect(() => {
    if (!target) return;
    target.ownerDocument.title = appName ? `${appName} — Vértice` : "Vértice";
  }, [target, appName]);

  return target ? createPortal(<AppPanel detached />, target) : null;
}
