import "./VisualizadorDeImagem.css";
import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { urlDoArquivo } from "@/lib/chat/cliente";
import { useChat } from "@/stores/chat";
import type { MensagemDoChat } from "@/types/chat";
import { IMAGEM } from "./tipos";

/**
 * Image of the chat in full screen, within the app — in the document where the drawer
 * is (in the highlighted window, open there). Esc or click outside closes; ← and → pass
 * through the images of the conversation.
 */
export function VisualizadorDeImagem({ documento }: { documento: Document }) {
  const { t } = useTranslation();
  const aberta = useChat((estado) => estado.imagemAberta);
  const mensagens = useChat((estado) => estado.mensagens);
  const abrirImagem = useChat((estado) => estado.abrirImagem);
  const imagens = useMemo(
    () =>
      mensagens.filter(
        (m): m is MensagemDoChat => "arquivo" in m && Boolean(m.arquivo && IMAGEM.test(m.arquivo.mime)),
      ),
    [mensagens],
  );
  const indice = imagens.findIndex((m) => m.id === aberta);
  const atual = indice >= 0 ? imagens[indice] : null;

  useEffect(() => {
    if (!atual) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") {
        evento.stopPropagation(); // does not close the drawer together
        abrirImagem(null);
      } else if (evento.key === "ArrowLeft" && indice > 0) abrirImagem(imagens[indice - 1]!.id);
      else if (evento.key === "ArrowRight" && indice < imagens.length - 1)
        abrirImagem(imagens[indice + 1]!.id);
    };
    documento.addEventListener("keydown", aoTeclar, true);
    return () => documento.removeEventListener("keydown", aoTeclar, true);
  }, [atual, indice, imagens, abrirImagem, documento]);

  if (!atual?.arquivo) return null;
  const url = urlDoArquivo(atual.arquivo.url);
  return createPortal(
    <div
      className="image-viewer"
      role="dialog"
      aria-label={t("chat.viewer.aria", { nome: atual.arquivo.nome })}
      data-testid="visualizador-de-imagem"
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) abrirImagem(null);
      }}
    >
      <header className="image-viewer-bar">
        <span className="image-viewer-name">
          {atual.arquivo.nome} <small>· {atual.autor}</small>
        </span>
        <span className="image-viewer-count">
          {t("chat.viewer.counter", {
            atual: indice + 1,
            total: imagens.length,
          })}
        </span>
        <a
          className="chat-icon-button"
          href={url}
          download={atual.arquivo.nome}
          aria-label={t("chat.viewer.download")}
          title={t("chat.viewer.download")}
        >
          <Icone nome="clipe" tamanho={18} />
        </a>
        <button
          type="button"
          className="chat-icon-button"
          aria-label={t("chat.viewer.close")}
          data-testid="fechar-imagem"
          onClick={() => abrirImagem(null)}
        >
          <Icone nome="fechar" tamanho={18} />
        </button>
      </header>
      {indice > 0 && (
        <button
          type="button"
          className="image-viewer-nav is-prev"
          aria-label={t("chat.viewer.previous")}
          onClick={() => abrirImagem(imagens[indice - 1]!.id)}
        >
          ‹
        </button>
      )}
      <img className="image-viewer-img" src={url} alt={atual.arquivo.nome} />
      {indice < imagens.length - 1 && (
        <button
          type="button"
          className="image-viewer-nav is-next"
          aria-label={t("chat.viewer.next")}
          onClick={() => abrirImagem(imagens[indice + 1]!.id)}
        >
          ›
        </button>
      )}
    </div>,
    documento.body,
  );
}
