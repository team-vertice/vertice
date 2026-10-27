import "./EmbedDoYoutube.css";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * Vídeo do YouTube no chat. Começa como miniatura com play: um iframe por link
 * deixaria o histórico pesado. O player só carrega no clique.
 *
 * O iframe NÃO recebe microfone nem câmera (a lista `allow` não os inclui), e o
 * domínio é o "nocookie", que não grava cookie de rastreio antes do play.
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
