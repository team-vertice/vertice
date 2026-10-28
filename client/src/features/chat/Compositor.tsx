import "./Compositor.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { abrirMicrofone } from "@/lib/audio/gravacaoDoMicrofone";
import { enviarArquivo, enviarTexto } from "@/lib/chat/cliente";
import { comecarGravacao, type Gravacao } from "@/lib/chat/gravador";
import { blocoDeCodigoAberto } from "@/lib/chat/markdown";
import { iniciais } from "@/lib/formato";
import { pedirComandos } from "@/lib/salas/comandos";
import { pedirPessoas } from "@/lib/salas/pessoas";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { prefixosDoCanal, useComandos } from "@/stores/comandos";
import { usePessoas } from "@/stores/pessoas";
import {
  aplicarComando,
  comandoEmCurso,
  filtrarComandos,
  type ComandoSugerido,
} from "./comandos";
import {
  aplicarMencao,
  filtrarMencoes,
  mencaoEmCurso,
  type MencaoSugerida,
} from "./mencoes";

const extensaoDe = (mime: string) => (mime.includes("ogg") ? "ogg" : "webm");

export function Compositor() {
  const { t } = useTranslation();
  const [texto, setTexto] = useState("");
  // Where the cursor is: This is what decides whether `@` is being typed now.
  const [caret, setCaret] = useState(0);
  const [indice, setIndice] = useState(0);
  // Mention discarded with Esc: the list does not return as long as the term is this.
  const [ignorada, setIgnorada] = useState<string | null>(null);
  const [gravando, setGravando] = useState<Gravacao | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  // Recording in progress also in a ref: cleaning when dismantling needs it,
  // and a state-dependent effect would rotate with each exchange — canceling the
  // recording just when the person clicks send.
  const emCurso = useRef<Gravacao | null>(null);
  // The server has already decided to "talk" to this socket; Here you just draw.
  // In local mode there are no exceptions and the composer remains as usual.
  const salaDoChat = useChat((estado) => estado.sala);
  // Whoever sees this channel: this is where the autocomplete names come from. THE
  // list is only requested when someone types `@`, so as not to sign the presence of
  // every chat open for nothing.
  const pessoasDoCanal = usePessoas((estado) =>
    salaDoChat ? estado.listas[salaDoChat] : undefined,
  );
  const mencao = mencaoEmCurso(texto, caret);
  const chaveDaMencao = mencao ? `${mencao.inicio}:${mencao.termo}` : null;
  const sugestoes =
    mencao && chaveDaMencao !== ignorada
      ? filtrarMencoes(pessoasDoCanal ?? [], mencao.termo)
      : [];
  // Commands: channel bots say what they know how to do; the prefix is ​​of the channel.
  const botsDoCanal = useComandos((estado) =>
    salaDoChat ? estado.listas[salaDoChat] : undefined,
  );
  const prefixos = prefixosDoCanal(botsDoCanal);
  const comando = comandoEmCurso(texto, caret, prefixos);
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
    if (mencao && salaDoChat) pedirPessoas(salaDoChat);
  }, [mencao?.inicio, salaDoChat]);

  // The list of commands is requested when opening `!` — and again with each opening,
  // because a bot may have connected (or registered command) since the last one.
  useEffect(() => {
    if (comando && salaDoChat) pedirComandos(salaDoChat);
  }, [comando?.inicio, comando?.prefixo, salaDoChat]);

  const podeConversar = useChamada((estado) => {
    if (estado.modo === "local") return true;
    // The list is resent with each permission change; the object in the room comes from
    // `room-joined` e pode estar velho. A lista manda.
    const resumo = estado.salas.find((item) => item.code === salaDoChat);
    if (resumo) return resumo.podeConversar !== false;
    if (estado.sala && estado.sala.code === salaDoChat)
      return estado.sala.podeConversar !== false;
    return true;
  });

  useEffect(() => {
    if (!gravando) return;
    setSegundos(0);
    const relogio = window.setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(relogio);
  }, [gravando]);

  // Closing the drawer in the middle of a recording cannot leave the microphone on.
  useEffect(() => () => emCurso.current?.cancelar(), []);

  const mandar = () => {
    enviarTexto(texto);
    setTexto("");
    setCaret(0);
  };

  /**
 * Puts the chosen handle in the place of the typed part and returns the cursor.
 */
  const escolherMencao = (sugestao: MencaoSugerida) => {
    if (!mencao) return;
    const fim = Math.max(caret, mencao.inicio + 1 + mencao.termo.length);
    const resultado = aplicarMencao(texto, mencao, fim, sugestao.handle);
    setTexto(resultado.texto);
    setCaret(resultado.caret);
    setIndice(0);
    // The focus returns to the field with the cursor after the mention: who was
    // escrevendo continua escrevendo.
    requestAnimationFrame(() => {
      const elemento = campo.current;
      if (!elemento) return;
      elemento.focus();
      elemento.setSelectionRange(resultado.caret, resultado.caret);
    });
  };

  /**
 * Puts the chosen command in place of the typed `!`, ready for arguments.
 */
  const escolherComando = (sugestao: ComandoSugerido) => {
    if (!comando) return;
    const resultado = aplicarComando(texto, comando, sugestao);
    setTexto(resultado.texto);
    setCaret(resultado.caret);
    setIndice(0);
    requestAnimationFrame(() => {
      const elemento = campo.current;
      if (!elemento) return;
      elemento.focus();
      elemento.setSelectionRange(resultado.caret, resultado.caret);
    });
  };

  async function gravar() {
    setErro(null);
    try {
      const gravacao = await comecarGravacao(abrirMicrofone);
      emCurso.current = gravacao;
      setGravando(gravacao);
    } catch {
      setErro(t("chat.composer.micError"));
    }
  }

  async function terminar(enviar: boolean) {
    const atual = gravando;
    if (!atual) return;
    emCurso.current = null;
    setGravando(null);
    if (!enviar) return atual.cancelar();
    const audio = await atual.parar();
    const agora = new Date();
    const nome = `voz-${agora.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${extensaoDe(audio.type)}`;
    void enviarArquivo(audio, nome, "voz");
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
      {erro && <p className="chat-composer-error">{erro}</p>}
      <input
        ref={seletor}
        type="file"
        multiple
        hidden
        data-testid="anexar-arquivo"
        onChange={(evento) => {
          for (const arquivo of evento.target.files ?? []) void enviarArquivo(arquivo, arquivo.name);
          evento.target.value = "";
        }}
      />
      <button
        type="button"
        className="chat-icon-button"
        title={t("chat.composer.attach")}
        aria-label={t("chat.composer.attach")}
        onClick={() => seletor.current?.click()}
      >
        <Icone nome="clipe" tamanho={18} />
      </button>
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
                // acontecer, e o cursor se perde.
                onMouseDown={(evento) => evento.preventDefault()}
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
                onMouseDown={(evento) => evento.preventDefault()}
                onClick={() => escolherComando(sugestao)}
              >
                <span className="chat-comando__nome">
                  {sugestao.prefixo}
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
        <textarea
          ref={campo}
        value={texto}
        rows={1}
        maxLength={4000}
        placeholder={t("chat.composer.placeholder")}
        aria-label={t("chat.composer.aria")}
        aria-autocomplete="list"
        aria-expanded={sugestoes.length > 0}
        aria-controls={sugestoes.length > 0 ? "mencoes-do-chat" : undefined}
        data-testid="campo-do-chat"
        onChange={(evento) => {
          setTexto(evento.target.value);
          setCaret(evento.target.selectionStart ?? evento.target.value.length);
        }}
        onSelect={(evento) => setCaret(evento.currentTarget.selectionStart ?? 0)}
        onKeyDown={(evento) => {
          // With an open list (mention or command), arrows and Enter are
          // her: without this, Enter would send the message in the middle of a `@`/`!`.
          if (menu && menu.total > 0) {
            if (evento.key === "ArrowDown") {
              evento.preventDefault();
              setIndice((atual) => (atual + 1) % menu.total);
              return;
            }
            if (evento.key === "ArrowUp") {
              evento.preventDefault();
              setIndice((atual) => (atual - 1 + menu.total) % menu.total);
              return;
            }
            if (evento.key === "Enter" || evento.key === "Tab") {
              evento.preventDefault();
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
          if (evento.key === "Escape" && chaveDaLista) {
            evento.preventDefault();
            setIgnorada(chaveDaLista);
            return;
          }
          // Enter sends; Shift+Enter breaks the line. With an open ```, Enter
          // also breaks: you are writing a block of code.
          if (evento.key === "Enter" && !evento.shiftKey && !blocoDeCodigoAberto(texto)) {
            evento.preventDefault();
            mandar();
          }
        }}
        />
      </div>
      {texto.trim() ? (
        <button
          type="button"
          className="chat-icon-button is-primary"
          title={t("chat.composer.send")}
          aria-label={t("chat.composer.send")}
          data-testid="enviar-mensagem"
          onClick={mandar}
        >
          <Icone nome="enviar" tamanho={18} />
        </button>
      ) : (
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
      )}
    </div>
  );
}
