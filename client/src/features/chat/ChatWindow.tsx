import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useChat } from "@/stores/chat";
import { GavetaDoChat } from "./ChatDrawer";

const WINDOW_NAME = "vertice-chat";

/**
 * Where the window appears: close to where the button was released, if known.
 */
let openAt: { x: number; y: number } | null = null;
export const openWindowAt = (point: { x: number; y: number } | null) => {
  openAt = point;
};

/**
 * Chat in its own window. The window is a blank page opened by the app
 * itself, and the chat is drawn in it by portal: same React, same state,
 * same connection — no second session on the server. Closing the window returns
 * chat to the app.
 */
export function ChatWindow() {
  const { t } = useTranslation();
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const appWindow = useRef<Window | null>(null);
  const detached = useChat((state) => state.detached);

  // Collapse (via the "back" button or by leaving the room) closes the window here
  // even without depending on who assembled this component.
  useEffect(() => {
    if (!detached && appWindow.current && !appWindow.current.closed) appWindow.current.close();
  }, [detached]);

  useEffect(() => {
    const { collapse, setNotice } = useChat.getState();
    const width = 420;
    const height = 640;
    const position = openAt
      ? `,left=${Math.round(openAt.x - width / 2)},top=${Math.round(openAt.y - 40)}`
      : "";
    const popup = window.open("", WINDOW_NAME, `popup,width=${width},height=${height}${position}`);
    if (!popup) {
      collapse();
      setNotice(t("chat.drawer.blocked"));
      return;
    }

    appWindow.current = popup;
    const doc = popup.document;
    doc.title = t("chat.drawer.windowTitle");
    // The app's styles go with it. `href` is already absolute, so the page in
    // white finds the same files.
    doc.head.replaceChildren(
      ...[...document.querySelectorAll('link[rel="stylesheet"], style')].map((original) => {
        const copy = original.cloneNode(true) as HTMLElement;
        if (original instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = original.href;
        return copy;
      }),
    );
    doc.body.className = "chat-janela";
    const root = doc.createElement("div");
    doc.body.replaceChildren(root);
    setTarget(root);
    popup.focus();

    // Closing the window (using the system's X) is the way to bring the chat back.
    const onClose = () => useChat.getState().collapse();
    popup.addEventListener("pagehide", onClose);
    return () => {
      popup.removeEventListener("pagehide", onClose);
      setTarget(null);
      appWindow.current = null;
      if (!popup.closed) popup.close();
    };
  }, []);

  return target ? createPortal(<GavetaDoChat destacada />, target) : null;
}
