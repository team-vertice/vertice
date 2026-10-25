import "./CartaoDePrevia.css";
import type { PreviaDeLink } from "@/types/chat";

/**
 * Cartão do link: site, título, descrição e imagem, como o servidor achou na
 * página. A imagem vem do próprio site (não passa pelo servidor do Vértice).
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
