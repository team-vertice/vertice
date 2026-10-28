import "./EmbedDoYoutube.css";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * YouTube video in chat. Starts as a thumbnail with play: one iframe per link
 * It would make the history heavy. The player only loads on click.
 *
 * The iframe does NOT receive a microphone or camera (the list `allow` does not include them), and the
 * domain is "nocookie", which does not record a tracking cookie before play.
 */
export function EmbedDoYoutube({ id }: { id: string }) {
  const { t } = useTranslation();
  const [tocando, setTocando] = useState(false);
  if (tocando)
    return (
      <div className="chat-embed chat-embed-video">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
          title={t("chat.youtube.videoTitle")}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          data-testid={`youtube-${id}`}
        />
      </div>
    );
  return (
    <button
      type="button"
      className="chat-embed chat-embed-video chat-embed-capa"
      aria-label={t("chat.youtube.play")}
      data-testid={`capa-youtube-${id}`}
      onClick={() => setTocando(true)}
    >
      <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
      <span className="chat-embed-play" aria-hidden="true">▶</span>
    </button>
  );
}
