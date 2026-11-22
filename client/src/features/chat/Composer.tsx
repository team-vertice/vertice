import "./Composer.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { abrirMicrofone } from "@/lib/audio/microphoneRecording";
import { uploadFile, sendText } from "@/lib/chat/client";
import { startRecording, type Recording } from "@/lib/chat/recorder";
import { openCodeBlock } from "@/lib/chat/markdown";
import { iniciais } from "@/lib/format";
import { pedirComandos } from "@/lib/rooms/commands";
import { requestPeople } from "@/lib/rooms/people";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { channelPrefixes, useCommands } from "@/stores/commands";
import { usePeople } from "@/stores/people";
import {
  aplicarComando,
  comandoEmCurso,
  filtrarComandos,
  type CommandSuggestion,
} from "./commands";
import type { ComandoDestacado } from "./MessageText";
import {
  aplicarMencao,
  filtrarMencoes,
  mencaoEmCurso,
  type MentionSuggestion,
} from "./mentions";

const extensaoDe = (mime: string) => (mime.includes("ogg") ? "ogg" : "webm");

export function Compositor() {
  const { t } = useTranslation();
  const [text, setTexto] = useState("");
  // Where the cursor is: This is what decides whether `@` is being typed now.
  const [caret, setCaret] = useState(0);
  const [indice, setIndice] = useState(0);
  // Mention discarded with Esc: the list does not return as long as the term is this.
  const [ignorada, setIgnorada] = useState<string | null>(null);
  const [gravando, setGravando] = useState<Recording | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [failure, setErro] = useState<string | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const eco = useRef<HTMLDivElement>(null);
  // Recording in progress also in a ref: cleaning when dismantling needs it,
  // and a state-dependent effect would rotate with each exchange — canceling the
  // recording just when the person clicks send.
  const emCurso = useRef<Recording | null>(null);
  // The server has already decided to "talk" to this socket; Here you just draw.
  // In local mode there are no exceptions and the composer remains as usual.
  const salaDoChat = useChat((state) => state.sala);
  // Whoever sees this channel: this is where the autocomplete names come from. THE
  // list is only requested when someone types `@`, so as not to sign the presence of
  // every chat open for nothing.
  const pessoasDoCanal = usePeople((state) =>
    salaDoChat ? state.listas[salaDoChat] : undefined,
  );
  const mencao = mencaoEmCurso(text, caret);
  const chaveDaMencao = mencao ? `${mencao.inicio}:${mencao.termo}` : null;
  const sugestoes =
    mencao && chaveDaMencao !== ignorada
      ? filtrarMencoes(pessoasDoCanal ?? [], mencao.termo)
      : [];
  // Commands: channel bots say what they know how to do; the prefix is ​​of the channel.
  const botsDoCanal = useCommands((state) =>
    salaDoChat ? state.listas[salaDoChat] : undefined,
  );
  const prefixes = channelPrefixes(botsDoCanal);
  const comando = comandoEmCurso(text, caret, prefixes);
  // Command in the field: the first word already matches a command from the room.
  const comandoDigitado = useMemo<ComandoDestacado | null>(() => {
    const trimmed = text.trimStart();
    if (!trimmed) return null;
    for (const bot of botsDoCanal ?? []) {
      const prefix = bot.prefix ?? bot.prefixo;
      if (!prefix || !trimmed.startsWith(prefix)) continue;
      const name = trimmed.slice(prefix.length).split(/\s/)[0] ?? "";
      if (!name) continue;
      const found = (bot.comandos ?? []).find(
        (item) => item.nome.toLowerCase() === name.toLowerCase(),
      );
      if (found) return { prefix, nome: found.nome };
    }
    return null;
  }, [text, botsDoCanal]);
  const chaveDoComando = comando ? `c:${comando.inicio}:${comando.termo}` : null;
  const sugestoesDeComando =
    comando && chaveDoComando !== ignorada
      ? filtrarComandos(botsDoCanal ?? [], comando)
      : [];
  // One list at a time: mention has priority (`@` is more specific).
  const menu = sugestoes.length
    ? { tipo: "mencao" as const, total: sugestoes.length }
    : sugestoesDeComando.length
      ? { tipo: "comando" as const, total: sugestoesDeComando.length }
      : null;
  const posicao = Math.min(indice, Math.max(0, (menu?.total ?? 0) - 1));

  useEffect(() => setIndice(0), [chaveDaMencao, chaveDoComando]);

  useEffect(() => {
    if (mencao && salaDoChat) requestPeople(salaDoChat);
  }, [mencao?.inicio, salaDoChat]);

  // The list of commands is requested when opening `!` — and again with each opening,
  // because a bot may have connected (or registered command) since the last one.
  // The first request happens as soon as the room opens: without it the store is
  // empty, so the composer would not even know that `!` is a prefix.
  useEffect(() => {
    if (salaDoChat) pedirComandos(salaDoChat);
  }, [salaDoChat]);

  // If the room opened before the bot announced its commands, the store is
  // still empty. Typing `!`/`/` asks again even without a known prefix.
  const typedPrefix = /^[!/]/.test(text);
  useEffect(() => {
    if (salaDoChat && (comando || typedPrefix)) pedirComandos(salaDoChat);
  }, [comando?.inicio, comando?.prefix, salaDoChat, typedPrefix]);

  const podeConversar = useCall((state) => {
    if (state.modo === "local") return true;
    // The list is resent with each permission change; the object in the room comes from
    // `room-joined` and may be old. The list rules.
    const resumo = state.salas.find((item) => item.code === salaDoChat);
    if (resumo) return resumo.podeConversar !== false;
    if (state.sala && state.sala.code === salaDoChat)
      return state.sala.podeConversar !== false;
    return true;
  });
  const podeAnexar = useCall((state) => {
    if (state.modo === "local") return true;
    const resumo = state.salas.find((item) => item.code === salaDoChat);
    if (resumo) return resumo.podeAnexar !== false;
    if (state.sala && state.sala.code === salaDoChat)
      return state.sala.podeAnexar !== false;
    return true;
  });

  useEffect(() => {
    if (!gravando) return;
    setSegundos(0);
    const relogio = window.setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(relogio);
  }, [gravando]);

  // Closing the drawer in the middle of a recording cannot leave the microphone on.
  useEffect(() => () => emCurso.current?.cancel(), []);

  const send = () => {
    sendText(text);
    setTexto("");
    setCaret(0);
  };

  /**
 * Puts the chosen handle in the place of the typed part and returns the cursor.
 */
  const escolherMencao = (sugestao: MentionSuggestion) => {
    if (!mencao) return;
    const fim = Math.max(caret, mencao.inicio + 1 + mencao.termo.length);
    const resultado = aplicarMencao(text, mencao, fim, sugestao.handle);
    setTexto(resultado.texto);
    setCaret(resultado.caret);
    setIndice(0);
    // The focus returns to the field with the cursor after the mention: who was
    // escrevendo continua escrevendo.
    requestAnimationFrame(() => {
      const element = campo.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(resultado.caret, resultado.caret);
    });
  };

  /**
 * Puts the chosen command in place of the typed `!`, ready for arguments.
 */
  const escolherComando = (sugestao: CommandSuggestion) => {
    if (!comando) return;
    const resultado = aplicarComando(text, comando, sugestao);
    setTexto(resultado.texto);
    setCaret(resultado.caret);
    setIndice(0);
    requestAnimationFrame(() => {
      const element = campo.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(resultado.caret, resultado.caret);
    });
  };

  async function gravar() {
    setErro(null);
    try {
      const gravacao = await startRecording(abrirMicrofone);
      emCurso.current = gravacao;
      setGravando(gravacao);
    } catch {
      setErro(t("chat.composer.micError"));
    }
  }

  async function terminar(send: boolean) {
    const atual = gravando;
    if (!atual) return;
    emCurso.current = null;
    setGravando(null);
    if (!send) return atual.cancel();
    const audio = await atual.stop();
    const now = new Date();
    const name = `voz-${now.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${extensaoDe(audio.type)}`;
    void uploadFile(audio, name, "voz");
  }

  if (!podeConversar)
    return (
      <p className="chat-composer-bloqueado" data-testid="chat-bloqueado">
        {t("chat.composer.blocked")}
      </p>
    );

  if (gravando)
    return (
      <div className="chat-composer is-recording" data-testid="gravando">
        <span className="chat-rec-dot" aria-hidden="true" />
        <span className="chat-rec-time">
          {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, "0")}
        </span>
        <button type="button" className="chat-ghost" onClick={() => void terminar(false)}>
          {t("chat.composer.cancel")}
        </button>
        <button
          type="button"
          className="chat-send"
          data-testid="enviar-gravacao"
          onClick={() => void terminar(true)}
        >
          {t("chat.composer.sendVoice")}
        </button>
      </div>
    );

  return (
    <div className="chat-composer">
      {failure && <p className="chat-composer-error">{failure}</p>}
      <input
        ref={seletor}
        type="file"
        multiple
        hidden
        data-testid="anexar-arquivo"
        onChange={(event) => {
          for (const file of event.target.files ?? []) void uploadFile(file, file.name);
          event.target.value = "";
        }}
      />
      {podeAnexar && (
        <button
          type="button"
          className="chat-icon-button"
          title={t("chat.composer.attach")}
          aria-label={t("chat.composer.attach")}
          onClick={() => seletor.current?.click()}
        >
          <Icone nome="clipe" tamanho={18} />
        </button>
      )}
      <div className="chat-composer__campo">
        {sugestoes.length > 0 && (
          <ul
            id="mencoes-do-chat"
            className="chat-mencoes"
            role="listbox"
            aria-label={t("chat.composer.mentionAria")}
            data-testid="mencoes"
          >
            {sugestoes.map((sugestao, posicaoAtual) => (
              <li
                key={`${sugestao.handle}:${sugestao.nome}`}
                role="option"
                aria-selected={posicaoAtual === posicao}
                className={`chat-mencao${posicaoAtual === posicao ? " is-ativa" : ""}`}
                data-testid={`mencao-${sugestao.handle}`}
                // Without this, the click takes focus away from the field before the click
                // happens, and the cursor is lost.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => escolherMencao(sugestao)}
              >
                <span className="chat-mencao__avatar" aria-hidden="true">
                  {iniciais(sugestao.nome)}
                </span>
                <span className="chat-mencao__nome">{sugestao.nome}</span>
                {/*
 * The name is what it reads; the handle is what goes into the text — and the
 *                     which remains valid if the nickname changes.
 */}
                <small>@{sugestao.handle}</small>
              </li>
            ))}
          </ul>
        )}
        {sugestoes.length === 0 && sugestoesDeComando.length > 0 && (
          <ul
            id="comandos-do-chat"
            className="chat-mencoes chat-mencoes--comandos"
            role="listbox"
            aria-label={t("chat.composer.commandsAria")}
            data-testid="comandos"
          >
            {sugestoesDeComando.map((sugestao, posicaoAtual) => (
              <li
                key={sugestao.chave}
                role="option"
                aria-selected={posicaoAtual === posicao}
                className={`chat-mencao${posicaoAtual === posicao ? " is-ativa" : ""}`}
                data-testid={`comando-${sugestao.nome}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => escolherComando(sugestao)}
              >
                <span className="chat-comando__nome">
                  <span className="chat-comando__prefix">{sugestao.prefix}</span>
                  {sugestao.nome}
                </span>
                <small>
                  {sugestao.descricao ? `${sugestao.descricao} · ` : ""}
                  {sugestao.bot}
                </small>
              </li>
            ))}
          </ul>
        )}
        <div className="chat-composer__destaque" ref={eco} aria-hidden="true">
          {comandoDigitado ? (
            <>
              {text.slice(0, text.length - text.trimStart().length)}
              <span className="chat-comando-realce__prefix">
                {comandoDigitado.prefix}
              </span>
              <span className="chat-comando-realce__name">
                {text.slice(
                  text.length - text.trimStart().length + comandoDigitado.prefix.length,
                  text.length - text.trimStart().length +
                    comandoDigitado.prefix.length +
                    comandoDigitado.nome.length,
                )}
              </span>
              {text.slice(
                text.length - text.trimStart().length +
                  comandoDigitado.prefix.length +
                  comandoDigitado.nome.length,
              )}
            </>
          ) : (
            text || " "
          )}
        </div>
        <textarea
          ref={campo}
        value={text}
        rows={1}
        maxLength={4000}
        placeholder={t("chat.composer.placeholder")}
        aria-label={t("chat.composer.aria")}
        aria-autocomplete="list"
        aria-expanded={sugestoes.length > 0}
        aria-controls={sugestoes.length > 0 ? "mencoes-do-chat" : undefined}
        data-testid="campo-do-chat"
        onChange={(event) => {
          setTexto(event.target.value);
          setCaret(event.target.selectionStart ?? event.target.value.length);
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
        onScroll={(event) => {
          if (eco.current) eco.current.scrollTop = event.currentTarget.scrollTop;
        }}
        onKeyDown={(event) => {
          // With an open list (mention or command), arrows and Enter are
          // her: without this, Enter would send the message in the middle of a `@`/`!`.
          if (menu && menu.total > 0) {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setIndice((atual) => (atual + 1) % menu.total);
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setIndice((atual) => (atual - 1 + menu.total) % menu.total);
              return;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault();
              if (menu.tipo === "mencao") {
                const escolhida = sugestoes[posicao];
                if (escolhida) escolherMencao(escolhida);
              } else {
                const escolhido = sugestoesDeComando[posicao];
                if (escolhido) escolherComando(escolhido);
              }
              return;
            }
          }
          // Esc closes the open list without changing the text.
          const chaveDaLista =
            menu?.tipo === "comando" ? chaveDoComando : chaveDaMencao;
          if (event.key === "Escape" && chaveDaLista) {
            event.preventDefault();
            setIgnorada(chaveDaLista);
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
          <Icone nome="enviar" tamanho={18} />
        </button>
      ) : podeAnexar ? (
        <button
          type="button"
          className="chat-icon-button"
          title={t("chat.composer.recordVoice")}
          aria-label={t("chat.composer.recordVoice")}
          data-testid="gravar-voz"
          onClick={() => void gravar()}
        >
          <Icone nome="microfone" tamanho={18} />
        </button>
      ) : null}
    </div>
  );
}
