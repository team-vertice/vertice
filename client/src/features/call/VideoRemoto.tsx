import "./VideoRemoto.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { fluxoDaTransmissaoDe } from "@/lib/runtime";

interface Props {
  peerId: string;
  nome: string;
  aoAbrirVolume: (peerId: string, nome: string, ancora: DOMRect) => void;
}

/** O <video> é montado uma vez por participante e só troca de fluxo quando ele
 *  muda — recriar o elemento a cada render era o que fazia a imagem piscar. */
export function VideoRemoto({ peerId, nome, aoAbrirVolume }: Props) {
  const { t } = useTranslation();
  const cartao = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const elemento = video.current;
    const fluxo = fluxoDaTransmissaoDe(peerId) ?? null;
    if (!elemento || elemento.srcObject === fluxo) return;
    elemento.srcObject = fluxo;
    // play() nem sempre devolve promessa; encapsular evita estourar quando ela
    // não vem.
    void Promise.resolve(elemento.play()).catch(() => {
      /* autoplay barrado: o clique de liberação resolve */
    });
  });

  // Tela cheia de verdade, a do sistema: é o que o usuário espera de um vídeo.
  const alternarTelaCheia = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await cartao.current?.requestFullscreen();
    } catch (erro) {
      console.warn("Tela cheia recusada:", erro);
    }
  };

  return (
    <article
      ref={cartao}
      className="remote-media-card"
      data-media-peer={peerId}
      data-testid={`transmissao-${peerId}`}
    >
      {/* Sem som, sempre. O fluxo remoto traz as trilhas de áudio junto com a
          imagem: deixar o <video> tocá-las faria o áudio sair duas vezes, uma
          aqui e outra pelo grafo de reprodução — e a daqui escaparia do volume
          por pessoa, do volume geral e da surdez, que só agem no grafo. */}
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        onDoubleClick={() => void alternarTelaCheia()}
      />
      <div className="media-bar">
        <span className="media-name">
          {t("call.video.sharing", { nome })}
        </span>
        <span className="media-actions">
          <button
            type="button"
            className="media-button"
            title={t("call.video.volume")}
            aria-label={t("call.video.volume")}
            data-testid={`volume-${peerId}`}
            onClick={(evento) => {
              evento.stopPropagation();
              aoAbrirVolume(peerId, nome, evento.currentTarget.getBoundingClientRect());
            }}
          >
            ◍
          </button>
          <button
            type="button"
            className="media-button"
            title={t("call.video.fullscreen")}
            aria-label={t("call.video.fullscreen")}
            data-testid={`tela-cheia-${peerId}`}
            onClick={() => void alternarTelaCheia()}
          >
            ⛶
          </button>
        </span>
      </div>
    </article>
  );
}
