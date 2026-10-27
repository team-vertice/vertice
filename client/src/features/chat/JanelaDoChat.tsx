import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useChat } from "@/stores/chat";
import { GavetaDoChat } from "./GavetaDoChat";

const NOME_DA_JANELA = "vertice-chat";

/** Onde a janela nasce: perto de onde o botão foi solto, se se sabe. */
let ondeAbrir: { x: number; y: number } | null = null;
export const abrirJanelaEm = (ponto: { x: number; y: number } | null) => {
  ondeAbrir = ponto;
};

/**
 * O chat numa janela própria. A janela é uma página em branco aberta por esta
 * mesma, e o chat é desenhado nela por portal: mesmo React, mesmo estado,
 * mesma conexão — nada de segunda sessão no servidor. Fechar a janela devolve
 * o chat para dentro do app.
 */
export function JanelaDoChat() {
  const { t } = useTranslation();
  const [alvo, setAlvo] = useState<HTMLElement | null>(null);
  const janela = useRef<Window | null>(null);
  const destacado = useChat((estado) => estado.destacado);

  // Recolher (pelo botão "voltar" ou por sair da sala) fecha a janela aqui
  // mesmo, sem depender de quem montou este componente.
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
    // Os estilos do app vão junto. `href` já vem absoluto, então a página em
    // branco acha os mesmos arquivos.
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

    // Fechar a janela (pelo X do sistema) é o jeito de trazer o chat de volta.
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
