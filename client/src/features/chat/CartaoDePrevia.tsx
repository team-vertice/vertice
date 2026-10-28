import "./CartaoDePrevia.css";
import type { PreviaDeLink } from "@/types/chat";

/**
 * Link card: website, title, description and image, as the server found it in
 * page. The image comes from the website itself (it does not go through the Vértice server).
 */
export function CartaoDePrevia({ previa }: { previa: PreviaDeLink }) {
  const soImagem = !previa.titulo && !previa.descricao;
  return (
    <a
      className={`chat-preview${soImagem ? " is-image" : ""}`}
      href={previa.url}
      target="_blank"
      rel="noreferrer noopener"
      data-testid="previa-de-link"
    >
      {!soImagem && (
        <span className="chat-preview-text">
          <small>{previa.site}</small>
          {previa.titulo && <b>{previa.titulo}</b>}
          {previa.descricao && <span>{previa.descricao}</span>}
        </span>
      )}
      {previa.imagem && <img src={previa.imagem} alt="" loading="lazy" referrerPolicy="no-referrer" />}
    </a>
  );
}
