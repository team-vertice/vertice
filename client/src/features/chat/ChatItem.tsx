import "./ChatItem.css";
import { useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { deleteMessage, pin, fileUrl } from "@/lib/chat/client";
import { youtubeId } from "@/lib/chat/links";
import { parse, linksOutsideCode } from "@/lib/chat/markdown";
import { formatarHorario, formatarTamanho } from "@/lib/format";
import { mencionaAlgum } from "@/lib/notifications/rules";
import { useChat } from "@/stores/chat";
import { useCall } from "@/stores/call";
import { usePeople } from "@/stores/people";
import { useCommands } from "@/stores/commands";
import type { ChatAttachment, ChatMessage, DeletedChatMessage } from "@/types/chat";
import { CartaoDePrevia } from "./PreviewCard";
import { EmbedDoYoutube } from "./YouTubeEmbed";
import {
  TextoDaMensagem,
  type ComandoDestacado,
  type DestaquesDeMencao,
} from "./MessageText";
import { IMAGEM, tipoDeMidia } from "./types";
import { useChosenOutput } from "./useChosenOutput";

function Midia({ tipo, url }: { tipo: "audio" | "video"; url: string }) {
  const element = useRef<HTMLMediaElement>(null);
  useChosenOutput(element);
  return tipo === "audio" ? (
    <audio ref={element} className="chat-audio" src={url} controls preload="metadata" />
  ) : (
    <video ref={element as React.RefObject<HTMLVideoElement>} className="chat-video" src={url} controls preload="metadata" />
  );
}

function Anexo({ anexo, idDaMensagem }: { anexo: ChatAttachment; idDaMensagem: string }) {
  const { t } = useTranslation();
  const abrirImagem = useChat((state) => state.abrirImagem);
  const url = fileUrl(anexo.url);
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

export function ItemDoChat({ mensagem: message }: { mensagem: ChatMessage | DeletedChatMessage }) {
  const { t } = useTranslation();
  // The server is the authority; This just avoids showing the delete button in
  // messages from someone else. The account says: the nickname may have changed since
  // the message went out.
  const autorAtual = useCall((state) => state.nome);
  const meuHandle = useCall((state) => state.perfil?.usuario ?? null);
  const minhaConta = useCall((state) => state.perfil?.id ?? null);
  const minhaMensagem = message.autorId
    ? message.autorId === minhaConta
    : message.autor === autorAtual;
  // A room moderator (`apagar_mensagens`) can remove other people's messages too.
  const codigoDoChat = useChat((state) => state.sala);
  const resumoDoChat = useCall((state) =>
    state.salas.find((sala) => sala.code === codigoDoChat),
  );
  const salaAberta = useCall((state) => {
    if (state.sala?.code === codigoDoChat) return state.sala;
    if (state.salaDeTexto?.code === codigoDoChat) return state.salaDeTexto;
    return null;
  });
  const podeApagar =
    resumoDoChat?.podeApagar ?? salaAberta?.podeApagar ?? false;
  // Whoever views the channel is who can be mentioned — the same list as in autocomplete.
  const room = useChat((state) => state.sala);
  const people = usePeople((state) => (room ? state.listas[room] : undefined));
  // Hooks are before the tombstone: an active message can become deleted
  // keeping the same React key, and conditional hooks would break this exchange.
  const text = "texto" in message ? message.texto : null;
  const blocos = useMemo(() => (text ? parse(text) : []), [text]);
  const bots = useCommands((state) => (room ? state.listas[room] : undefined));
  // A command at the start of the message: prefix green, name yellow.
  const comando = useMemo<ComandoDestacado | undefined>(() => {
    if (!text) return undefined;
    for (const bot of bots ?? []) {
      const prefix = bot.prefix ?? bot.prefixo;
      if (!prefix) continue;
      for (const item of bot.comandos ?? []) {
        const completo = `${prefix}${item.nome}`;
        if (!text.toLowerCase().startsWith(completo.toLowerCase())) continue;
        const depois = text.charAt(completo.length);
        if (depois && !/\s/.test(depois)) continue;
        return { prefix, nome: item.nome };
      }
    }
    return undefined;
  }, [text, bots]);
  const destaques = useMemo<DestaquesDeMencao>(() => {
    const handles = (people ?? []).map((person) => person.usuario);
    if (meuHandle && !handles.includes(meuHandle)) handles.push(meuHandle);
    return { handles, meuHandle };
  }, [people, meuHandle]);
  // Mention me: by `@handle` (what autocomplete inserts) or by name
  // display, for those who wrote the name by hand.
  const menciona =
    text !== null &&
    mencionaAlgum(text, [meuHandle, autorAtual]);
  const youtube = useMemo(
    () =>
      [...new Set(linksOutsideCode(blocos).map(youtubeId).filter((id): id is string => Boolean(id)))].slice(
        0,
        MAXIMO_DE_EMBEDS,
      ),
    [blocos],
  );
  if ("excluidaEm" in message) {
    return (
      <article className="chat-item is-deleted" data-testid={`item-${message.id}`}>
        <p className="chat-deleted">{t("chat.item.deleted")}</p>
      </article>
    );
  }
  const pinned = Boolean(message.fixadaEm);
  return (
    <article
      className={`chat-item${pinned ? " is-pinned" : ""}${menciona ? " is-mencao" : ""}`}
      data-testid={`item-${message.id}`}
      data-mencao={menciona ? "sim" : undefined}
    >
      <header>
        <b>{message.autor}</b>
        {message.autorBot && (
          <span
            className="chat-bot-tag"
            title={t("chat.item.bot")}
            data-testid={`bot-${message.id}`}
          >
            BOT
          </span>
        )}
        <time dateTime={new Date(message.criadaEm).toISOString()}>
          {formatarHorario(message.criadaEm)}
        </time>
        {(minhaMensagem || podeApagar) && (
          <button
            type="button"
            className="chat-delete"
            aria-label={t("chat.item.delete")}
            title={t("chat.item.delete")}
            data-testid={`deleteMessage-${message.id}`}
            onClick={() => {
              if (window.confirm(t("chat.item.deleteConfirm"))) deleteMessage(message.id);
            }}
          >
            <Icone nome="fechar" tamanho={14} />
          </button>
        )}
        <button
          type="button"
          className="chat-pin"
          aria-pressed={pinned}
          title={pinned ? t("chat.item.unpin") : t("chat.item.pin")}
          aria-label={pinned ? t("chat.item.unpin") : t("chat.item.pin")}
          data-testid={`pin-${message.id}`}
          onClick={() => pin(message.id, !pinned)}
        >
          <Icone nome="alfinete" tamanho={14} />
        </button>
      </header>
      {message.tipo === "voz" && (
        <span className="chat-tag">{t("chat.item.voice")}</span>
      )}
      {blocos.length > 0 && (
        <TextoDaMensagem blocos={blocos} destaques={destaques} comando={comando} />
      )}
      {youtube.map((id) => (
        <EmbedDoYoutube key={id} id={id} />
      ))}
      {message.previa && <CartaoDePrevia previa={message.previa} />}
      {message.arquivo && <Anexo anexo={message.arquivo} idDaMensagem={message.id} />}
      {pinned && message.fixadaPor && (
        <small className="chat-pinned-by">
          {t("chat.item.pinnedBy", { nome: message.fixadaPor })}
        </small>
      )}
    </article>
  );
}
