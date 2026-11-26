import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useStreaming } from "@/stores/streaming";
import { registerDetachedStageRoot } from "@/lib/runtime/stageWindow";
import { PalcoDeVoz } from "./VoiceStage";

interface Props {
  onOpenVolume: (peerId: string, name: string, anchor: DOMRect) => void;
}

const WINDOW_NAME = "vertice-palco";

/**
 * The stage in its own window. Like the detached chat, the window is a blank
 * page opened by the app itself and the stage is drawn in it by portal: same
 * React, same state, same connection — no second session on the server.
 * Closing the window brings the stage back to the room.
 */
export function StageWindow({ onOpenVolume }: Props) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const { attachStage: collapseStage } = useStreaming.getState();
    const width = 960;
    const height = 620;
    const popup = window.open(
      "",
      WINDOW_NAME,
      `popup,width=${width},height=${height}`,
    );
    if (!popup) {
      collapseStage();
      return;
    }

    const doc = popup.document;
    doc.title = "Palco — Vértice";
    // Theme variables are inline on the main document; the popup needs them
    // to render the same palette.
    doc.documentElement.style.cssText = document.documentElement.style.cssText;

    // The app's styles go with it. `href` is already absolute, so the page in
    // white finds the same files.
    doc.head.replaceChildren(
      ...[...document.querySelectorAll('link[rel="stylesheet"], style')].map(
        (original) => {
          const copy = original.cloneNode(true) as HTMLElement;
          if (original instanceof HTMLLinkElement)
            (copy as HTMLLinkElement).href = original.href;
          return copy;
        },
      ),
    );

    // The layout classes live on the app's <body>; mirror the ones that govern
    // the stage so the same CSS rules keep working in the new window.
    const applyClasses = () => {
      const classNames = ["palco-janela"];
      for (const name of document.body.classList) {
        if (
          name === "in-room" ||
          name === "tem-transmissao" ||
          name === "layout-mobile" ||
          name.startsWith("view-")
        )
          classNames.push(name);
      }
      doc.body.className = classNames.join(" ");
    };
    applyClasses();
    const observer = new MutationObserver(applyClasses);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const root = doc.createElement("div");
    root.className = "palco-janela-root";
    doc.body.replaceChildren();
    // Carry the animated theme background (image/GIF) into the detached window.
    const background = document.querySelector(".app-background");
    if (background) doc.body.append(background.cloneNode(true));
    doc.body.append(root);
    registerDetachedStageRoot(root);
    setTarget(root);
    popup.focus();

    // Closing the window (using the system's X) brings the stage back.
    const onClose = () => useStreaming.getState().attachStage();
    popup.addEventListener("pagehide", onClose);
    return () => {
      popup.removeEventListener("pagehide", onClose);
      observer.disconnect();
      registerDetachedStageRoot(null);
      setTarget(null);
      if (!popup.closed) popup.close();
    };
  }, []);

  return target
    ? createPortal(<PalcoDeVoz onOpenVolume={onOpenVolume} />, target)
    : null;
}
