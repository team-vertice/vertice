import "./RemoteVideo.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { streamOf } from "@/lib/runtime";

interface Props {
  peerId: string;
  name: string;
  onOpenVolume: (peerId: string, name: string, anchor: DOMRect) => void;
}

/**
 * The <video> is mounted once per participant and only changes stream when it
 *  changes — recreating the element with each render was what made the image flicker.
 */
export function RemoteVideo({ peerId, name, onOpenVolume }: Props) {
  const { t } = useTranslation();
  const card = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    const stream = streamOf(peerId) ?? null;
    if (!element || element.srcObject === stream) return;
    element.srcObject = stream;
    // play() does not always return a promise; wrapping it prevents a burst when it
    // doesn't come.
    void Promise.resolve(element.play()).catch(() => {
      /*
 * Barred autoplay: release click resolves
 */
    });
  });

  // Real full screen, the system screen: this is what the user expects from a video.
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await card.current?.requestFullscreen();
    } catch (failure) {
      console.warn("Fullscreen refused:", failure);
    }
  };

  return (
    <article
      ref={card}
      className="remote-media-card"
      data-media-peer={peerId}
      data-testid={`transmissao-${peerId}`}
    >
      {/*
 * No sound, always. Remote streaming brings the audio tracks along with the
 *           image: letting <video> play them would make the audio output twice, once
 *           here and another through the playback graph — and the one here would escape the volume
 *           per person, general volume and deafness, which only act on the graph.
 */}
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        onDoubleClick={() => void toggleFullscreen()}
      />
      <div className="media-bar">
        <span className="media-name">
          {t("call.video.sharing", { nome: name })}
        </span>
        <span className="media-actions">
          <button
            type="button"
            className="media-button"
            title={t("call.video.volume")}
            aria-label={t("call.video.volume")}
            data-testid={`volume-${peerId}`}
            onClick={(event) => {
              event.stopPropagation();
              onOpenVolume(peerId, name, event.currentTarget.getBoundingClientRect());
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
            onClick={() => void toggleFullscreen()}
          >
            ⛶
          </button>
        </span>
      </div>
    </article>
  );
}
