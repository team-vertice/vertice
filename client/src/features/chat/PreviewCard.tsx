import "./PreviewCard.css";
import type { LinkPreview } from "@/types/chat";

/**
 * Link card: website, title, description and image, as the server found it in
 * the page. The image comes from the website itself (it does not go through the Vértice server).
 */
export function LinkPreviewCard({ preview }: { preview: LinkPreview }) {
  const imageOnly = !preview.titulo && !preview.descricao;
  return (
    <a
      className={`chat-preview${imageOnly ? " is-image" : ""}`}
      href={preview.url}
      target="_blank"
      rel="noreferrer noopener"
      data-testid="previa-de-link"
    >
      {!imageOnly && (
        <span className="chat-preview-text">
          <small>{preview.site}</small>
          {preview.titulo && <b>{preview.titulo}</b>}
          {preview.descricao && <span>{preview.descricao}</span>}
        </span>
      )}
      {preview.imagem && <img src={preview.imagem} alt="" loading="lazy" referrerPolicy="no-referrer" />}
    </a>
  );
}
