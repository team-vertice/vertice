import "./ChatItem.css";
import { useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { deleteMessage, pin, fileUrl } from "@/lib/chat/client";
import { youtubeId } from "@/lib/chat/links";
import { parse, linksOutsideCode } from "@/lib/chat/markdown";
import { formatFileSize, formatTime } from "@/lib/format";
import { mentionsAny } from "@/lib/notifications/rules";
import { useChat } from "@/stores/chat";
import { useCall } from "@/stores/call";
import { usePeople } from "@/stores/people";
import { useCommands } from "@/stores/commands";
import type { ChatAttachment, ChatMessage, DeletedChatMessage } from "@/types/chat";
import { LinkPreviewCard } from "./PreviewCard";
import { YouTubeEmbed } from "./YouTubeEmbed";
import {
  MessageText,
  type HighlightedCommand,
  type MentionHighlights,
} from "./MessageText";
import { IMAGE, mediaType } from "./types";
import { useChosenOutput } from "./useChosenOutput";

function MediaPlayer({ type, url }: { type: "audio" | "video"; url: string }) {
  const element = useRef<HTMLMediaElement>(null);
  useChosenOutput(element);
  return type === "audio" ? (
    <audio ref={element} className="chat-audio" src={url} controls preload="metadata" />
  ) : (
    <video ref={element as React.RefObject<HTMLVideoElement>} className="chat-video" src={url} controls preload="metadata" />
  );
}

function Attachment({ attachment, messageId }: { attachment: ChatAttachment; messageId: string }) {
  const { t } = useTranslation();
  const showImage = useChat((state) => state.showImage);
  const url = fileUrl(attachment.url);
  if (IMAGE.test(attachment.mime))
    return (
      <button
        type="button"
        className="chat-image"
        aria-label={t("chat.item.openImage", { nome: attachment.nome })}
        data-testid={`abrir-imagem-${messageId}`}
        onClick={() => showImage(messageId)}
      >
        <img src={url} alt={attachment.nome} loading="lazy" />
      </button>
    );
  const type = mediaType(attachment);
  if (type) return <MediaPlayer type={type} url={url} />;
  return (
    <a className="chat-file" href={url} download={attachment.nome}>
      <Icon name="paperclip" size={16} />
      <span className="chat-file-name">{attachment.nome}</span>
      <small>{formatFileSize(attachment.tamanho)}</small>
    </a>
  );
}

// More than this, a message just becomes a video wall.
const MAX_EMBEDS = 3;

export function ChatItem({ message }: { message: ChatMessage | DeletedChatMessage }) {
  const { t } = useTranslation();
  // The server is the authority; this just avoids showing the delete button on
  // messages from someone else. The account says: the nickname may have changed since
  // the message went out.
  const currentAuthor = useCall((state) => state.name);
  const myHandle = useCall((state) => state.profile?.userName ?? null);
  const myAccount = useCall((state) => state.profile?.id ?? null);
  const myMessage = message.autorId
    ? message.autorId === myAccount
    : message.autor === currentAuthor;
  // A room moderator (`apagar_mensagens`) can remove other people's messages too.
  const chatCode = useChat((state) => state.room);
  const chatSummary = useCall((state) =>
    state.rooms.find((roomItem) => roomItem.code === chatCode),
  );
  const openRoom = useCall((state) => {
    if (state.room?.code === chatCode) return state.room;
    if (state.textRoom?.code === chatCode) return state.textRoom;
    return null;
  });
  const canDelete =
    chatSummary?.podeApagar ?? openRoom?.podeApagar ?? false;
  // Whoever views the channel is who can be mentioned — the same list as in autocomplete.
  const room = useChat((state) => state.room);
  const people = usePeople((state) => (room ? state.lists[room] : undefined));
  // Hooks are before the tombstone: an active message can become deleted
  // keeping the same React key, and conditional hooks would break this exchange.
  const text = "texto" in message ? message.texto : null;
  const blocks = useMemo(() => (text ? parse(text) : []), [text]);
  const bots = useCommands((state) => (room ? state.lists[room] : undefined));
  // A command at the start of the message: prefix green, name yellow.
  const command = useMemo<HighlightedCommand | undefined>(() => {
    if (!text) return undefined;
    for (const bot of bots ?? []) {
      const prefix = bot.prefix ?? bot.prefixo;
      if (!prefix) continue;
      for (const item of bot.comandos ?? []) {
        const complete = `${prefix}${item.nome}`;
        if (!text.toLowerCase().startsWith(complete.toLowerCase())) continue;
        const after = text.charAt(complete.length);
        if (after && !/\s/.test(after)) continue;
        return { prefix, name: item.nome };
      }
    }
    return undefined;
  }, [text, bots]);
  const highlights = useMemo<MentionHighlights>(() => {
    const handles = (people ?? []).map((person) => person.usuario);
    if (myHandle && !handles.includes(myHandle)) handles.push(myHandle);
    return { handles, myHandle };
  }, [people, myHandle]);
  // Mention me: by `@handle` (what autocomplete inserts) or by display
  // name, for those who wrote the name by hand.
  const mentions =
    text !== null &&
    mentionsAny(text, [myHandle, currentAuthor]);
  const youtube = useMemo(
    () =>
      [...new Set(linksOutsideCode(blocks).map(youtubeId).filter((id): id is string => Boolean(id)))].slice(
        0,
        MAX_EMBEDS,
      ),
    [blocks],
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
      className={`chat-item${pinned ? " is-pinned" : ""}${mentions ? " is-mention" : ""}`}
      data-testid={`item-${message.id}`}
      data-mencao={mentions ? "sim" : undefined}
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
          {formatTime(message.criadaEm)}
        </time>
        {(myMessage || canDelete) && (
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
            <Icon name="close" size={14} />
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
          <Icon name="pin" size={14} />
        </button>
      </header>
      {message.tipo === "voz" && (
        <span className="chat-tag">{t("chat.item.voice")}</span>
      )}
      {blocks.length > 0 && (
        <MessageText blocks={blocks} highlights={highlights} command={command} />
      )}
      {youtube.map((id) => (
        <YouTubeEmbed key={id} id={id} />
      ))}
      {message.previa && <LinkPreviewCard preview={message.previa} />}
      {message.arquivo && <Attachment attachment={message.arquivo} messageId={message.id} />}
      {pinned && message.fixadaPor && (
        <small className="chat-pinned-by">
          {t("chat.item.pinnedBy", { nome: message.fixadaPor })}
        </small>
      )}
    </article>
  );
}
