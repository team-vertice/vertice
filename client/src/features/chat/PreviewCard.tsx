import "./PreviewCard.css";
import type { LinkPreview } from "@/types/chat";

/**
 * Link card: website, title, description and image, as the server found it in
 * the page. The image comes from the website itself (it does not go through the Vértice server).
 */
export function LinkPreviewCard({ preview }: { preview: LinkPreview }) {
  const imageOnly = !preview.title && !preview.description;
  return (
    <a
      className={`chat-preview${imageOnly ? " is-image" : ""}`}
      href={preview.url}
      target="_blank"
      rel="noreferrer noopener"
      data-testid="link-preview"
    >
      {!imageOnly && (
        <span className="chat-preview-text">
          <small>{preview.site}</small>
          {preview.title && <b>{preview.title}</b>}
          {preview.description && <span>{preview.description}</span>}
        </span>
      )}
      {preview.image && <img src={preview.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
    </a>
  );
}
