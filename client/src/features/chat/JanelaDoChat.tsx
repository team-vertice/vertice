import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useChat } from "@/stores/chat";
import { GavetaDoChat } from "./GavetaDoChat";

const NOME_DA_JANELA = "vertice-chat";

/**
 * Where the window appears: close to where the button was released, if known.
 */
let ondeAbrir: { x: number; y: number } | null = null;
export const abrirJanelaEm = (ponto: { x: number; y: number } | null) => {
  ondeAbrir = ponto;
};

/**
 * Chat in your own window. The window is a blank page opened by this
 * same, and the chat is designed in it by portal: same React, same state,
 * same connection — no second session on the server. Closing the window returns
 * chat within the app.
 */
export function JanelaDoChat() {
  const { t } = useTranslation();
  const [alvo, setAlvo] = useState<HTMLElement | null>(null);
  const janela = useRef<Window | null>(null);
  const destacado = useChat((estado) => estado.destacado);

  // Collapse (via the "back" button or by leaving the room) closes the window here
  // even, without depending on who assembled this component.
  useEffect(() => {
    if (!destacado && janela.current && !janela.current.closed) janela.current.close();
  }, [destacado]);

  useEffect(() => {
    const { recolher, definirAviso } = useChat.getState();
    const largura = 420;
    const altura = 640;
    const posicao = ondeAbrir
      ? `,left=${Math.round(ondeAbrir.x - largura / 2)},top=${Math.round(ondeAbrir.y - 40)}`
      : "";
    const filha = window.open("", NOME_DA_JANELA, `popup,width=${largura},height=${altura}${posicao}`);
    if (!filha) {
      recolher();
      definirAviso(t("chat.drawer.blocked"));
      return;
    }

    janela.current = filha;
    const documento = filha.document;
    documento.title = t("chat.drawer.windowTitle");
    // The app's styles go with it. `href` is already absolute, so the page in
    // white finds the same files.
    documento.head.replaceChildren(
      ...[...document.querySelectorAll('link[rel="stylesheet"], style')].map((original) => {
        const copia = original.cloneNode(true) as HTMLElement;
        if (original instanceof HTMLLinkElement) (copia as HTMLLinkElement).href = original.href;
        return copia;
      }),
    );
    documento.body.className = "chat-janela";
    const raiz = documento.createElement("div");
    documento.body.replaceChildren(raiz);
    setAlvo(raiz);
    filha.focus();

    // Closing the window (using the system's X) is the way to bring the chat back.
    const aoFechar = () => useChat.getState().recolher();
    filha.addEventListener("pagehide", aoFechar);
    return () => {
      filha.removeEventListener("pagehide", aoFechar);
      setAlvo(null);
      janela.current = null;
      if (!filha.closed) filha.close();
    };
  }, []);

  return alvo ? createPortal(<GavetaDoChat destacada />, alvo) : null;
}
