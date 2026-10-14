import { Icone } from "@/components/Icone";
import { fixar, urlDoArquivo } from "@/lib/chat/cliente";
import { formatarHorario, formatarTamanho } from "@/lib/formato";
import type { AnexoDoChat, MensagemDoChat } from "@/types/chat";

// Os mesmos tipos que o servidor deixa abrir na página; o resto é download.
const IMAGEM = /^image\/(png|jpeg|gif|webp|avif|bmp)$/;
const VIDEO = /^video\/(mp4|webm|ogg)$/;

function Anexo({ anexo }: { anexo: AnexoDoChat }) {
  const url = urlDoArquivo(anexo.url);
  if (IMAGEM.test(anexo.mime))
    return (
      <a className="chat-image" href={url} target="_blank" rel="noreferrer">
        <img src={url} alt={anexo.nome} loading="lazy" />
      </a>
    );
  if (anexo.mime.startsWith("audio/"))
    return <audio className="chat-audio" src={url} controls preload="metadata" />;
  if (VIDEO.test(anexo.mime))
    return <video className="chat-video" src={url} controls preload="metadata" />;
  return (
    <a className="chat-file" href={url} download={anexo.nome}>
      <Icone nome="clipe" tamanho={16} />
      <span className="chat-file-name">{anexo.nome}</span>
      <small>{formatarTamanho(anexo.tamanho)}</small>
    </a>
  );
}

export function ItemDoChat({ mensagem }: { mensagem: MensagemDoChat }) {
  const fixado = Boolean(mensagem.fixadaEm);
  return (
    <article className={`chat-item${fixado ? " is-pinned" : ""}`} data-testid={`item-${mensagem.id}`}>
      <header>
        <b>{mensagem.autor}</b>
        <time dateTime={new Date(mensagem.criadaEm).toISOString()}>
          {formatarHorario(mensagem.criadaEm)}
        </time>
        <button
          type="button"
          className="chat-pin"
          aria-pressed={fixado}
          title={fixado ? "Desafixar" : "Fixar"}
          aria-label={fixado ? "Desafixar" : "Fixar"}
          data-testid={`fixar-${mensagem.id}`}
          onClick={() => fixar(mensagem.id, !fixado)}
        >
          <Icone nome="alfinete" tamanho={14} />
        </button>
      </header>
      {mensagem.tipo === "voz" && <span className="chat-tag">mensagem de voz</span>}
      {mensagem.texto && <p className="chat-text">{mensagem.texto}</p>}
      {mensagem.arquivo && <Anexo anexo={mensagem.arquivo} />}
      {fixado && mensagem.fixadaPor && (
        <small className="chat-pinned-by">fixado por {mensagem.fixadaPor}</small>
      )}
    </article>
  );
}
