import { useEffect, useRef } from "react";
import { fluxoDaTransmissaoDe } from "@/lib/runtime";

interface Props {
  peerId: string;
  nome: string;
  aoAbrirVolume: (peerId: string, nome: string, ancora: DOMRect) => void;
}

/** O <video> é montado uma vez por participante e só troca de fluxo quando ele
 *  muda — recriar o elemento a cada render era o que fazia a imagem piscar. */
export function VideoRemoto({ peerId, nome, aoAbrirVolume }: Props) {
  const cartao = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const elemento = video.current;
    const fluxo = fluxoDaTransmissaoDe(peerId) ?? null;
    if (!elemento || elemento.srcObject === fluxo) return;
    elemento.srcObject = fluxo;
    void elemento.play().catch(() => {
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
      <video
        ref={video}
        autoPlay
        playsInline
        onDoubleClick={() => void alternarTelaCheia()}
      />
      <div className="media-bar">
        <span className="media-name">{nome} está compartilhando</span>
        <span className="media-actions">
          <button
            type="button"
            className="media-button"
            title="Volume desta transmissão"
            aria-label="Volume desta transmissão"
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
            title="Tela cheia"
            aria-label="Tela cheia"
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
