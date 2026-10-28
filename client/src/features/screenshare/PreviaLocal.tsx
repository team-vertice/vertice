import "./PreviaLocal.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useJanelaEmFoco } from "@/hooks/useJanelaEmFoco";
import { fluxoDaMinhaTela } from "@/lib/runtime";
import { useTransmissao } from "@/stores/transmissao";

/**
 * Preview of what you are sharing.
 *
 * The image only runs with the app in focus: outside of it, no one is looking, and decoding
 * the screen itself would cost the transmission frames. In focus, sharing this
 * same screen, the preview shows itself within itself — it is the expected mirror, and it is the
 * price of being able to check out what's going on.
 *
 * Always muted: it's the audio you're sending yourself.
 */
export function PreviaLocal() {
  const { t } = useTranslation();
  const sharing = useTransmissao((state) => state.compartilhando);
  const emFoco = useJanelaEmFoco();
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (!emFoco) {
      element.pause();
      return;
    }
    const fluxo = fluxoDaMinhaTela();
    if (element.srcObject !== fluxo) element.srcObject = fluxo;
    // play() does not always return promise; encapsulate prevents it from bursting when it
    // doesn't come.
    void Promise.resolve(element.play()).catch(() => {
      /*
 * no user gesture yet: next click resolves
 */
    });
  }, [emFoco, sharing]);

  if (!sharing) return null;

  return (
    <article
      className="remote-media-card is-previa"
      data-testid="previa-local"
      aria-label={t("call.screenshare.previewAria")}
    >
      <video ref={video} autoPlay playsInline muted />
      {!emFoco && (
        <p className="previa-pausada" data-testid="previa-pausada">
          {t("call.screenshare.paused")}
        </p>
      )}
      <div className="media-bar">
        <span className="media-name">
          {t("call.screenshare.youAreSharing")}
        </span>
      </div>
    </article>
  );
}
