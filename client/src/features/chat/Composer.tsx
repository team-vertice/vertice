import "./Composer.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { openMicrophone } from "@/lib/audio/microphoneRecording";
import { uploadFile, sendText } from "@/lib/chat/client";
import { startRecording, type Recording } from "@/lib/chat/recorder";
import { openCodeBlock } from "@/lib/chat/markdown";
import { initials } from "@/lib/format";
import { requestCommands } from "@/lib/rooms/commands";
import { requestPeople } from "@/lib/rooms/people";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { channelPrefixes, useCommands } from "@/stores/commands";
import { usePeople } from "@/stores/people";
import {
  applyCommand,
  commandInProgress,
  filterCommands,
  type CommandSuggestion,
} from "./commands";
import type { HighlightedCommand } from "./MessageText";
import {
  applyMention,
  filterMentions,
  mentionInProgress,
  type MentionSuggestion,
} from "./mentions";

const extensionOf = (mime: string) => (mime.includes("ogg") ? "ogg" : "webm");

export function Composer() {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  // Where the cursor is: This is what decides whether `@` is being typed now.
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  // Mention discarded with Esc: the list does not return as long as the term is this.
  const [ignored, setIgnored] = useState<string | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const highlightMirror = useRef<HTMLDivElement>(null);
  // Recording in progress also in a ref: cleaning when dismantling needs it,
  // and a state-dependent effect would rotate with each exchange — canceling the
  // recording just when the person clicks send.
  const inProgress = useRef<Recording | null>(null);
  // The server has already decided to "talk" to this socket; Here you just draw.
  // In local mode there are no exceptions and the composer remains as usual.
  const chatRoom = useChat((state) => state.room);
  // Whoever sees this channel: this is where the autocomplete names come from. THE
  // list is only requested when someone types `@`, so as not to sign the presence of
  // every chat open for nothing.
  const channelPeople = usePeople((state) =>
    chatRoom ? state.lists[chatRoom] : undefined,
  );
  const mention = mentionInProgress(text, caret);
  const mentionKey = mention ? `${mention.start}:${mention.term}` : null;
  const suggestions =
    mention && mentionKey !== ignored
      ? filterMentions(channelPeople ?? [], mention.term)
      : [];
  // Commands: channel bots say what they know how to do; the prefix is ​​of the channel.
  const channelBots = useCommands((state) =>
    chatRoom ? state.lists[chatRoom] : undefined,
  );
  const prefixes = channelPrefixes(channelBots);
  const command = commandInProgress(text, caret, prefixes);
  // Command in the field: the first word already matches a command from the room.
  const typedCommand = useMemo<HighlightedCommand | null>(() => {
    const trimmed = text.trimStart();
    if (!trimmed) return null;
    for (const bot of channelBots ?? []) {
      const prefix = bot.prefix ?? bot.prefixo;
      if (!prefix || !trimmed.startsWith(prefix)) continue;
      const name = trimmed.slice(prefix.length).split(/\s/)[0] ?? "";
      if (!name) continue;
      const found = (bot.comandos ?? []).find(
        (item) => item.nome.toLowerCase() === name.toLowerCase(),
      );
      if (found) return { prefix, name: found.nome };
    }
    return null;
  }, [text, channelBots]);
  const commandKey = command ? `c:${command.start}:${command.term}` : null;
  const commandSuggestions =
    command && commandKey !== ignored
      ? filterCommands(channelBots ?? [], command)
      : [];
  // One list at a time: mention has priority (`@` is more specific).
  const menu = suggestions.length
    ? { type: "mencao" as const, total: suggestions.length }
    : commandSuggestions.length
      ? { type: "comando" as const, total: commandSuggestions.length }
      : null;
  const selection = Math.min(activeIndex, Math.max(0, (menu?.total ?? 0) - 1));

  useEffect(() => setActiveIndex(0), [mentionKey, commandKey]);

  useEffect(() => {
    if (mention && chatRoom) requestPeople(chatRoom);
  }, [mention?.start, chatRoom]);

  // The list of commands is requested when opening `!` — and again with each opening,
  // because a bot may have connected (or registered command) since the last one.
  // The first request happens as soon as the room opens: without it the store is
  // empty, so the composer would not even know that `!` is a prefix.
  useEffect(() => {
    if (chatRoom) requestCommands(chatRoom);
  }, [chatRoom]);

  // If the room opened before the bot announced its commands, the store is
  // still empty. Typing `!`/`/` asks again even without a known prefix.
  const typedPrefix = /^[!/]/.test(text);
  useEffect(() => {
    if (chatRoom && (command || typedPrefix)) requestCommands(chatRoom);
  }, [command?.start, command?.prefix, chatRoom, typedPrefix]);

  const canChat = useCall((state) => {
    if (state.mode === "local") return true;
    // The list is resent with each permission change; the object in the room comes from
    // `room-joined` and may be old. The list rules.
    const summary = state.rooms.find((item) => item.code === chatRoom);
    if (summary) return summary.podeConversar !== false;
    if (state.room && state.room.code === chatRoom)
      return state.room.podeConversar !== false;
    return true;
  });
  const canAttach = useCall((state) => {
    if (state.mode === "local") return true;
    const summary = state.rooms.find((item) => item.code === chatRoom);
    if (summary) return summary.podeAnexar !== false;
    if (state.room && state.room.code === chatRoom)
      return state.room.podeAnexar !== false;
    return true;
  });

  useEffect(() => {
    if (!recording) return;
    setSeconds(0);
    const relogio = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(relogio);
  }, [recording]);

  // Closing the drawer in the middle of a recording cannot leave the microphone on.
  useEffect(() => () => inProgress.current?.cancel(), []);

  const send = () => {
    sendText(text);
    setText("");
    setCaret(0);
  };

  /**
 * Puts the chosen handle in the place of the typed part and returns the cursor.
 */
  const chooseMention = (suggestion: MentionSuggestion) => {
    if (!mention) return;
    const end = Math.max(caret, mention.start + 1 + mention.term.length);
    const result = applyMention(text, mention, end, suggestion.handle);
    setText(result.text);
    setCaret(result.caret);
    setActiveIndex(0);
    // The focus returns to the field with the cursor after the mention: who was
    // escrevendo continua escrevendo.
    requestAnimationFrame(() => {
      const element = textarea.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(result.caret, result.caret);
    });
  };

  /**
 * Puts the chosen command in place of the typed `!`, ready for arguments.
 */
  const chooseCommand = (suggestion: CommandSuggestion) => {
    if (!command) return;
    const result = applyCommand(text, command, suggestion);
    setText(result.text);
    setCaret(result.caret);
    setActiveIndex(0);
    requestAnimationFrame(() => {
      const element = textarea.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(result.caret, result.caret);
    });
  };

  async function record() {
    setError(null);
    try {
      const capture = await startRecording(openMicrophone);
      inProgress.current = capture;
      setRecording(capture);
    } catch {
      setError(t("chat.composer.micError"));
    }
  }

  async function finish(send: boolean) {
    const current = recording;
    if (!current) return;
    inProgress.current = null;
    setRecording(null);
    if (!send) return current.cancel();
    const audio = await current.stop();
    const now = new Date();
    const name = `voice-${now.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${extensionOf(audio.type)}`;
    void uploadFile(audio, name, "voz");
  }

  if (!canChat)
    return (
      <p className="chat-composer-bloqueado" data-testid="chat-bloqueado">
        {t("chat.composer.blocked")}
      </p>
    );

  if (recording)
    return (
      <div className="chat-composer is-recording" data-testid="gravando">
        <span className="chat-rec-dot" aria-hidden="true" />
        <span className="chat-rec-time">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </span>
        <button type="button" className="chat-ghost" onClick={() => void finish(false)}>
          {t("chat.composer.cancel")}
        </button>
        <button
          type="button"
          className="chat-send"
          data-testid="enviar-gravacao"
          onClick={() => void finish(true)}
        >
          {t("chat.composer.sendVoice")}
        </button>
      </div>
    );

  return (
    <div className="chat-composer">
      {error && <p className="chat-composer-error">{error}</p>}
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        data-testid="anexar-arquivo"
        onChange={(event) => {
          for (const file of event.target.files ?? []) void uploadFile(file, file.name);
          event.target.value = "";
        }}
      />
      {canAttach && (
        <button
          type="button"
          className="chat-icon-button"
          title={t("chat.composer.attach")}
          aria-label={t("chat.composer.attach")}
          onClick={() => fileInput.current?.click()}
        >
          <Icon name="paperclip" size={18} />
        </button>
      )}
      <div className="chat-composer__field">
        {suggestions.length > 0 && (
          <ul
            id="mencoes-do-chat"
            className="chat-mentions"
            role="listbox"
            aria-label={t("chat.composer.mentionAria")}
            data-testid="mencoes"
          >
            {suggestions.map((suggestion, currentIndex) => (
              <li
                key={`${suggestion.handle}:${suggestion.name}`}
                role="option"
                aria-selected={currentIndex === selection}
                className={`chat-mention${currentIndex === selection ? " is-active" : ""}`}
                data-testid={`mencao-${suggestion.handle}`}
                // Without this, the click takes focus away from the field before the click
                // happens, and the cursor is lost.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseMention(suggestion)}
              >
                <span className="chat-mention__avatar" aria-hidden="true">
                  {initials(suggestion.name)}
                </span>
                <span className="chat-mention__name">{suggestion.name}</span>
                {/*
 * The name is what it reads; the handle is what goes into the text — and the
 *                     which remains valid if the nickname changes.
 */}
                <small>@{suggestion.handle}</small>
              </li>
            ))}
          </ul>
        )}
        {suggestions.length === 0 && commandSuggestions.length > 0 && (
          <ul
            id="comandos-do-chat"
            className="chat-mentions chat-mentions--commands"
            role="listbox"
            aria-label={t("chat.composer.commandsAria")}
            data-testid="comandos"
          >
            {commandSuggestions.map((suggestion, currentIndex) => (
              <li
                key={suggestion.key}
                role="option"
                aria-selected={currentIndex === selection}
                className={`chat-mention${currentIndex === selection ? " is-active" : ""}`}
                data-testid={`comando-${suggestion.name}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseCommand(suggestion)}
              >
                <span className="chat-command__name">
                  <span className="chat-command__prefix">{suggestion.prefix}</span>
                  {suggestion.name}
                </span>
                <small>
                  {suggestion.description ? `${suggestion.description} · ` : ""}
                  {suggestion.bot}
                </small>
              </li>
            ))}
          </ul>
        )}
        <div className="chat-composer__highlight" ref={highlightMirror} aria-hidden="true">
          {typedCommand ? (
            <>
              {text.slice(0, text.length - text.trimStart().length)}
              <span className="chat-command-highlight__prefix">
                {typedCommand.prefix}
              </span>
              <span className="chat-command-highlight__name">
                {text.slice(
                  text.length - text.trimStart().length + typedCommand.prefix.length,
                  text.length - text.trimStart().length +
                    typedCommand.prefix.length +
                    typedCommand.name.length,
                )}
              </span>
              {text.slice(
                text.length - text.trimStart().length +
                  typedCommand.prefix.length +
                  typedCommand.name.length,
              )}
            </>
          ) : (
            text || " "
          )}
        </div>
        <textarea
          ref={textarea}
        value={text}
        rows={1}
        maxLength={4000}
        placeholder={t("chat.composer.placeholder")}
        aria-label={t("chat.composer.aria")}
        aria-autocomplete="list"
        aria-expanded={suggestions.length > 0}
        aria-controls={suggestions.length > 0 ? "mencoes-do-chat" : undefined}
        data-testid="campo-do-chat"
        onChange={(event) => {
          setText(event.target.value);
          setCaret(event.target.selectionStart ?? event.target.value.length);
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
        onScroll={(event) => {
          if (highlightMirror.current) highlightMirror.current.scrollTop = event.currentTarget.scrollTop;
        }}
        onKeyDown={(event) => {
          // With an open list (mention or command), arrows and Enter are
          // her: without this, Enter would send the message in the middle of a `@`/`!`.
          if (menu && menu.total > 0) {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((current) => (current + 1) % menu.total);
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((current) => (current - 1 + menu.total) % menu.total);
              return;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault();
              if (menu.type === "mencao") {
                const selected = suggestions[selection];
                if (selected) chooseMention(selected);
              } else {
                const chosen = commandSuggestions[selection];
                if (chosen) chooseCommand(chosen);
              }
              return;
            }
          }
          // Esc closes the open list without changing the text.
          const listKey =
            menu?.type === "comando" ? commandKey : mentionKey;
          if (event.key === "Escape" && listKey) {
            event.preventDefault();
            setIgnored(listKey);
            return;
          }
          // Enter sends; Shift+Enter breaks the line. With an open ```, Enter
          // also breaks: you are writing a block of code.
          if (event.key === "Enter" && !event.shiftKey && !openCodeBlock(text)) {
            event.preventDefault();
            send();
          }
        }}
        />
      </div>
      {text.trim() ? (
        <button
          type="button"
          className="chat-icon-button is-primary"
          title={t("chat.composer.send")}
          aria-label={t("chat.composer.send")}
          data-testid="enviar-mensagem"
          onClick={send}
        >
          <Icon name="send" size={18} />
        </button>
      ) : canAttach ? (
        <button
          type="button"
          className="chat-icon-button"
          title={t("chat.composer.recordVoice")}
          aria-label={t("chat.composer.recordVoice")}
          data-testid="gravar-voz"
          onClick={() => void record()}
        >
          <Icon name="microphone" size={18} />
        </button>
      ) : null}
    </div>
  );
}
