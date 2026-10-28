import "./VideoRemoto.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { fluxoDaTransmissaoDe } from "@/lib/runtime";

interface Props {
  peerId: string;
  nome: string;
  aoAbrirVolume: (peerId: string, nome: string, ancora: DOMRect) => void;
}

/**
 * The <video> is mounted once per participant and only changes stream when it
 *  changes — recreating the element with each render was what made the image flicker.
 */
export function VideoRemoto({ peerId, nome, aoAbrirVolume }: Props) {
  const { t } = useTranslation();
  const cartao = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const elemento = video.current;
    const fluxo = fluxoDaTransmissaoDe(peerId) ?? null;
    if (!elemento || elemento.srcObject === fluxo) return;
    elemento.srcObject = fluxo;
    // play() does not always return promise; encapsulate prevents it from bursting when it
    // doesn't come.
    void Promise.resolve(elemento.play()).catch(() => {
      /*
 * Barred autoplay: release click resolves
 */
    });
  });

  // Real full screen, the system screen: this is what the user expects from a video.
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
      {/*
 * No sound, always. Remote streaming brings the audio tracks along with the
 *           image: letting <video> play them would make the audio output twice, once
 *           here and another through the reproduction graph — and the one here would escape the volume
 *           per person, general volume and deafness, which only act on the graph.
 */}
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
