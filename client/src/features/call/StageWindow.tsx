import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useStreaming } from "@/stores/streaming";
import { registrarRaizDoPalcoDestacado } from "@/lib/runtime/stageWindow";
import { PalcoDeVoz } from "./VoiceStage";

interface Props {
  aoAbrirVolume: (peerId: string, nome: string, ancora: DOMRect) => void;
}

const NOME_DA_JANELA = "vertice-palco";

/**
 * The stage in its own window. Like the detached chat, the window is a blank
 * page opened by the app itself and the stage is drawn in it by portal: same
 * React, same state, same connection — no second session on the server.
 * Closing the window brings the stage back to the room.
 */
export function JanelaDoPalco({ aoAbrirVolume }: Props) {
  const [alvo, setAlvo] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const { attachStage: recolherPalco } = useStreaming.getState();
    const largura = 960;
    const altura = 620;
    const filha = window.open(
      "",
      NOME_DA_JANELA,
      `popup,width=${largura},height=${altura}`,
    );
    if (!filha) {
      recolherPalco();
      return;
    }

    const doc = filha.document;
    doc.title = "Palco — Vértice";
    // Theme variables are inline on the main document; the popup needs them
    // to render the same palette.
    doc.documentElement.style.cssText = document.documentElement.style.cssText;

    // The app's styles go with it. `href` is already absolute, so the page in
    // white finds the same files.
    doc.head.replaceChildren(
      ...[...document.querySelectorAll('link[rel="stylesheet"], style')].map(
        (original) => {
          const copia = original.cloneNode(true) as HTMLElement;
          if (original instanceof HTMLLinkElement)
            (copia as HTMLLinkElement).href = original.href;
          return copia;
        },
      ),
    );

    // The layout classes live on the app's <body>; mirror the ones that govern
    // the stage so the same CSS rules keep working in the new window.
    const aplicarClasses = () => {
      const classes = ["palco-janela"];
      for (const classe of document.body.classList) {
        if (
          classe === "in-room" ||
          classe === "tem-transmissao" ||
          classe === "layout-mobile" ||
          classe.startsWith("view-")
        )
          classes.push(classe);
      }
      doc.body.className = classes.join(" ");
    };
    aplicarClasses();
    const observador = new MutationObserver(aplicarClasses);
    observador.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const raiz = doc.createElement("div");
    raiz.className = "palco-janela-root";
    doc.body.replaceChildren();
    // Carry the animated theme background (image/GIF) into the detached window.
    const fundo = document.querySelector(".app-background");
    if (fundo) doc.body.append(fundo.cloneNode(true));
    doc.body.append(raiz);
    registrarRaizDoPalcoDestacado(raiz);
    setAlvo(raiz);
    filha.focus();

    // Closing the window (using the system's X) brings the stage back.
    const aoFechar = () => useStreaming.getState().attachStage();
    filha.addEventListener("pagehide", aoFechar);
    return () => {
      filha.removeEventListener("pagehide", aoFechar);
      observador.disconnect();
      registrarRaizDoPalcoDestacado(null);
      setAlvo(null);
      if (!filha.closed) filha.close();
    };
  }, []);

  return alvo
    ? createPortal(<PalcoDeVoz aoAbrirVolume={aoAbrirVolume} />, alvo)
    : null;
}
