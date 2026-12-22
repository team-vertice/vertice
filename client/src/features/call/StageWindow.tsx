import { followPopupTheme } from "@/lib/theme/popup";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useStreaming } from "@/stores/streaming";
import { registerDetachedStageRoot } from "@/lib/runtime/stageWindow";
import { VoiceStage } from "./VoiceStage";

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
    doc.title = "Stage — Vértice";
    const stopTheme = followPopupTheme(doc);

    // The layout classes live on the app's <body>; mirror the ones that govern
    // the stage so the same CSS rules keep working in the new window.
    const applyClasses = () => {
      const classNames = ["stage-window"];
      for (const name of document.body.classList) {
        if (
          name === "in-room" ||
          name === "has-stream" ||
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
    root.className = "stage-window-root";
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
      stopTheme();
      registerDetachedStageRoot(null);
      setTarget(null);
      if (!popup.closed) popup.close();
    };
  }, []);

  return target
    ? createPortal(<VoiceStage onOpenVolume={onOpenVolume} />, target)
    : null;
}
