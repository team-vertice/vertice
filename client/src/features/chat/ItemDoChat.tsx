import "./ItemDoChat.css";
import { useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { apagar, fixar, urlDoArquivo } from "@/lib/chat/cliente";
import { idDoYoutube } from "@/lib/chat/links";
import { interpretar, linksForaDoCodigo } from "@/lib/chat/markdown";
import { formatarHorario, formatarTamanho } from "@/lib/formato";
import { mencionaAlgum } from "@/lib/notificacoes/regras";
import { useChat } from "@/stores/chat";
import { useChamada } from "@/stores/chamada";
import { usePessoas } from "@/stores/pessoas";
import type { AnexoDoChat, MensagemDoChat, MensagemExcluidaDoChat } from "@/types/chat";
import { CartaoDePrevia } from "./CartaoDePrevia";
import { EmbedDoYoutube } from "./EmbedDoYoutube";
import { TextoDaMensagem, type DestaquesDeMencao } from "./TextoDaMensagem";
import { IMAGEM, tipoDeMidia } from "./tipos";
import { useSaidaEscolhida } from "./useSaidaEscolhida";

function Midia({ tipo, url }: { tipo: "audio" | "video"; url: string }) {
  const elemento = useRef<HTMLMediaElement>(null);
  useSaidaEscolhida(elemento);
  return tipo === "audio" ? (
    <audio ref={elemento} className="chat-audio" src={url} controls preload="metadata" />
  ) : (
    <video ref={elemento as React.RefObject<HTMLVideoElement>} className="chat-video" src={url} controls preload="metadata" />
  );
}

function Anexo({ anexo, idDaMensagem }: { anexo: AnexoDoChat; idDaMensagem: string }) {
  const { t } = useTranslation();
  const abrirImagem = useChat((estado) => estado.abrirImagem);
  const url = urlDoArquivo(anexo.url);
  if (IMAGEM.test(anexo.mime))
    return (
      <button
        type="button"
        className="chat-image"
        aria-label={t("chat.item.openImage", { nome: anexo.nome })}
        data-testid={`abrir-imagem-${idDaMensagem}`}
        onClick={() => abrirImagem(idDaMensagem)}
      >
        <img src={url} alt={anexo.nome} loading="lazy" />
      </button>
    );
  const tipo = tipoDeMidia(anexo);
  if (tipo) return <Midia tipo={tipo} url={url} />;
  return (
    <a className="chat-file" href={url} download={anexo.nome}>
      <Icone nome="clipe" tamanho={16} />
      <span className="chat-file-name">{anexo.nome}</span>
      <small>{formatarTamanho(anexo.tamanho)}</small>
    </a>
  );
}

// More than this, a message just becomes a video wall.
const MAXIMO_DE_EMBEDS = 3;

export function ItemDoChat({ mensagem }: { mensagem: MensagemDoChat | MensagemExcluidaDoChat }) {
  const { t } = useTranslation();
  // The server is the authority; This just avoids showing the delete button in
  // messages from someone else. The account says: the nickname may have changed since
  // the message went out.
  const autorAtual = useChamada((estado) => estado.nome);
  const meuHandle = useChamada((estado) => estado.perfil?.usuario ?? null);
  const minhaConta = useChamada((estado) => estado.perfil?.id ?? null);
  const minhaMensagem = mensagem.autorId
    ? mensagem.autorId === minhaConta
    : mensagem.autor === autorAtual;
  // Whoever views the channel is who can be mentioned — the same list as in autocomplete.
  const sala = useChat((estado) => estado.sala);
  const pessoas = usePessoas((estado) => (sala ? estado.listas[sala] : undefined));
  // Hooks are before the tombstone: an active message can become deleted
  // keeping the same React key, and conditional hooks would break this exchange.
  const texto = "texto" in mensagem ? mensagem.texto : null;
  const blocos = useMemo(() => (texto ? interpretar(texto) : []), [texto]);
  const destaques = useMemo<DestaquesDeMencao>(() => {
    const handles = (pessoas ?? []).map((pessoa) => pessoa.usuario);
    if (meuHandle && !handles.includes(meuHandle)) handles.push(meuHandle);
    return { handles, meuHandle };
  }, [pessoas, meuHandle]);
  // Mention me: by `@handle` (what autocomplete inserts) or by name
  // display, for those who wrote the name by hand.
  const menciona =
    texto !== null &&
    mencionaAlgum(texto, [meuHandle, autorAtual]);
  const youtube = useMemo(
    () =>
      [...new Set(linksForaDoCodigo(blocos).map(idDoYoutube).filter((id): id is string => Boolean(id)))].slice(
        0,
        MAXIMO_DE_EMBEDS,
      ),
    [blocos],
  );
  if ("excluidaEm" in mensagem) {
    return (
      <article className="chat-item is-deleted" data-testid={`item-${mensagem.id}`}>
        <p className="chat-deleted">{t("chat.item.deleted")}</p>
      </article>
    );
  }
  const fixado = Boolean(mensagem.fixadaEm);
  return (
    <article
      className={`chat-item${fixado ? " is-pinned" : ""}${menciona ? " is-mencao" : ""}`}
      data-testid={`item-${mensagem.id}`}
      data-mencao={menciona ? "sim" : undefined}
    >
      <header>
        <b>{mensagem.autor}</b>
        {mensagem.autorBot && (
          <span
            className="chat-bot-tag"
            title={t("chat.item.bot")}
            data-testid={`bot-${mensagem.id}`}
          >
            BOT
          </span>
        )}
        <time dateTime={new Date(mensagem.criadaEm).toISOString()}>
          {formatarHorario(mensagem.criadaEm)}
        </time>
        {minhaMensagem && (
          <button
            type="button"
            className="chat-delete"
            aria-label={t("chat.item.delete")}
            title={t("chat.item.delete")}
            data-testid={`apagar-${mensagem.id}`}
            onClick={() => {
              if (window.confirm(t("chat.item.deleteConfirm"))) apagar(mensagem.id);
            }}
          >
            <Icone nome="fechar" tamanho={14} />
          </button>
        )}
        <button
          type="button"
          className="chat-pin"
          aria-pressed={fixado}
          title={fixado ? t("chat.item.unpin") : t("chat.item.pin")}
          aria-label={fixado ? t("chat.item.unpin") : t("chat.item.pin")}
          data-testid={`fixar-${mensagem.id}`}
          onClick={() => fixar(mensagem.id, !fixado)}
        >
          <Icone nome="alfinete" tamanho={14} />
        </button>
      </header>
      {mensagem.tipo === "voz" && (
        <span className="chat-tag">{t("chat.item.voice")}</span>
      )}
      {blocos.length > 0 && (
        <TextoDaMensagem blocos={blocos} destaques={destaques} />
      )}
      {youtube.map((id) => (
        <EmbedDoYoutube key={id} id={id} />
      ))}
      {mensagem.previa && <CartaoDePrevia previa={mensagem.previa} />}
      {mensagem.arquivo && <Anexo anexo={mensagem.arquivo} idDaMensagem={mensagem.id} />}
      {fixado && mensagem.fixadaPor && (
        <small className="chat-pinned-by">
          {t("chat.item.pinnedBy", { nome: mensagem.fixadaPor })}
        </small>
      )}
    </article>
  );
}
