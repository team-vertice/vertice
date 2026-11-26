import "./LocalPreview.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useWindowFocus } from "@/hooks/useWindowFocus";
import { myScreenStream } from "@/lib/runtime";
import { useStreaming } from "@/stores/streaming";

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
export function LocalPreview() {
  const { t } = useTranslation();
  const sharing = useStreaming((state) => state.sharing);
  const focused = useWindowFocus();
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (!focused) {
      element.pause();
      return;
    }
    const stream = myScreenStream();
    if (element.srcObject !== stream) element.srcObject = stream;
    // play() does not always return promise; encapsulate prevents it from bursting when it
    // doesn't come.
    void Promise.resolve(element.play()).catch(() => {
      /*
 * no user gesture yet: next click resolves
 */
    });
  }, [focused, sharing]);

  if (!sharing) return null;

  return (
    <article
      className="remote-media-card is-preview"
      data-testid="local-preview"
      aria-label={t("call.screenshare.previewAria")}
    >
      <video ref={video} autoPlay playsInline muted />
      {!focused && (
        <p className="preview-paused" data-testid="paused-preview">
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
