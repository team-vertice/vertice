import "./ImageViewer.css";
import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { fileUrl } from "@/lib/chat/client";
import { useChat } from "@/stores/chat";
import type { ChatMessage } from "@/types/chat";
import { IMAGE } from "./types";

/**
 * Image of the chat in full screen, within the app — in the document where the drawer
 * is (in the detached window, open there). Esc or click outside closes; ← and → go
 * through the images of the conversation.
 */
export function ImageViewer({ targetDocument }: { targetDocument: Document }) {
  const { t } = useTranslation();
  const openImage = useChat((state) => state.openImage);
  const messages = useChat((state) => state.messages);
  const showImage = useChat((state) => state.showImage);
  const images = useMemo(
    () =>
      messages.filter(
        (m): m is ChatMessage => "attachment" in m && Boolean(m.attachment && IMAGE.test(m.attachment.mime)),
      ),
    [messages],
  );
  const index = images.findIndex((m) => m.id === openImage);
  const current = index >= 0 ? images[index] : null;

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation(); // does not close the drawer together
        showImage(null);
      } else if (event.key === "ArrowLeft" && index > 0) showImage(images[index - 1]!.id);
      else if (event.key === "ArrowRight" && index < images.length - 1)
        showImage(images[index + 1]!.id);
    };
    targetDocument.addEventListener("keydown", onKeyDown, true);
    return () => targetDocument.removeEventListener("keydown", onKeyDown, true);
  }, [current, index, images, showImage, targetDocument]);

  if (!current?.attachment) return null;
  const url = fileUrl(current.attachment.url);
  return createPortal(
    <div
      className="image-viewer"
      role="dialog"
      aria-label={t("chat.viewer.aria", { fileName: current.attachment.fileName })}
      data-testid="image-viewer"
      onClick={(event) => {
        if (event.target === event.currentTarget) showImage(null);
      }}
    >
      <header className="image-viewer-bar">
        <span className="image-viewer-name">
          {current.attachment.fileName} <small>· {current.author}</small>
        </span>
        <span className="image-viewer-count">
          {t("chat.viewer.counter", {
            atual: index + 1,
            total: images.length,
          })}
        </span>
        <a
          className="chat-icon-button"
          href={url}
          download={current.attachment.fileName}
          aria-label={t("chat.viewer.download")}
          title={t("chat.viewer.download")}
        >
          <Icon name="paperclip" size={18} />
        </a>
        <button
          type="button"
          className="chat-icon-button"
          aria-label={t("chat.viewer.close")}
          data-testid="close-image"
          onClick={() => showImage(null)}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      {index > 0 && (
        <button
          type="button"
          className="image-viewer-nav is-prev"
          aria-label={t("chat.viewer.previous")}
          onClick={() => showImage(images[index - 1]!.id)}
        >
          ‹
        </button>
      )}
      <img className="image-viewer-img" src={url} alt={current.attachment.fileName} />
      {index < images.length - 1 && (
        <button
          type="button"
          className="image-viewer-nav is-next"
          aria-label={t("chat.viewer.next")}
          onClick={() => showImage(images[index + 1]!.id)}
        >
          ›
        </button>
      )}
    </div>,
    targetDocument.body,
  );
}
