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
  // Onde o cursor está: é o que decide se `@` está sendo digitado agora.
  const [caret, setCaret] = useState(0);
  const [indice, setIndice] = useState(0);
  // Menção descartada com Esc: a lista não volta enquanto o termo for este.
  const [ignorada, setIgnorada] = useState<string | null>(null);
  const [gravando, setGravando] = useState<Gravacao | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  // A gravação em curso também numa ref: a limpeza ao desmontar precisa dela,
  // e um efeito que dependesse do estado rodaria a cada troca — cancelando a
  // gravação justo quando a pessoa clica em enviar.
  const emCurso = useRef<Gravacao | null>(null);
  // O servidor já resolveu "conversar" para este socket; aqui só se desenha.
  // No modo local não há exceções e o compositor fica como sempre.
  const salaDoChat = useChat((estado) => estado.sala);
  // Quem enxerga este canal: é daqui que saem os nomes do autocompletar. A
  // lista só é pedida quando alguém digita `@`, para não assinar presença de
  // todo chat aberto à toa.
  const pessoasDoCanal = usePessoas((estado) =>
    salaDoChat ? estado.listas[salaDoChat] : undefined,
  );
  const mencao = mencaoEmCurso(texto, caret);
  const chaveDaMencao = mencao ? `${mencao.inicio}:${mencao.termo}` : null;
  const sugestoes =
    mencao && chaveDaMencao !== ignorada
      ? filtrarMencoes(pessoasDoCanal ?? [], mencao.termo)
      : [];
  // Comandos: os bots do canal dizem o que sabem fazer; o prefixo é do canal.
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
  // Uma lista por vez: menção tem prioridade (o `@` é mais específico).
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

  // A lista de comandos é pedida ao abrir o `!` — e de novo a cada abertura,
  // porque um bot pode ter conectado (ou registrado comando) desde a última.
  useEffect(() => {
    if (comando && salaDoChat) pedirComandos(salaDoChat);
  }, [comando?.inicio, comando?.prefixo, salaDoChat]);

  const podeConversar = useChamada((estado) => {
    if (estado.modo === "local") return true;
    // A lista é reenviada a cada mudança de permissão; o objeto da sala vem do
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

  // Fechar a gaveta no meio de uma gravação não pode deixar o microfone aceso.
  useEffect(() => () => emCurso.current?.cancelar(), []);

  const mandar = () => {
    enviarTexto(texto);
    setTexto("");
    setCaret(0);
  };

  /** Põe o handle escolhido no lugar do trecho digitado e devolve o cursor. */
  const escolherMencao = (sugestao: MencaoSugerida) => {
    if (!mencao) return;
    const fim = Math.max(caret, mencao.inicio + 1 + mencao.termo.length);
    const resultado = aplicarMencao(texto, mencao, fim, sugestao.handle);
    setTexto(resultado.texto);
    setCaret(resultado.caret);
    setIndice(0);
    // O foco volta para o campo com o cursor depois da menção: quem estava
    // escrevendo continua escrevendo.
    requestAnimationFrame(() => {
      const elemento = campo.current;
      if (!elemento) return;
      elemento.focus();
      elemento.setSelectionRange(resultado.caret, resultado.caret);
    });
  };

  /** Põe o comando escolhido no lugar do `!` digitado, pronto para argumentos. */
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
                // Sem isto, o clique tira o foco do campo antes de o clique
                // acontecer, e o cursor se perde.
                onMouseDown={(evento) => evento.preventDefault()}
                onClick={() => escolherMencao(sugestao)}
              >
                <span className="chat-mencao__avatar" aria-hidden="true">
                  {iniciais(sugestao.nome)}
                </span>
                <span className="chat-mencao__nome">{sugestao.nome}</span>
                {/* O nome é o que se lê; o handle é o que entra no texto — e o
                    que continua valendo se o nick mudar. */}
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
          // Com uma lista aberta (menção ou comando), as setas e o Enter são
          // dela: sem isso, Enter enviaria a mensagem no meio de um `@`/`!`.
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
          // Esc fecha a lista que está aberta sem mexer no texto.
          const chaveDaLista =
            menu?.tipo === "comando" ? chaveDoComando : chaveDaMencao;
          if (evento.key === "Escape" && chaveDaLista) {
            evento.preventDefault();
            setIgnorada(chaveDaLista);
            return;
          }
          // Enter envia; Shift+Enter quebra a linha. Com um ``` aberto, Enter
          // também quebra: está escrevendo um bloco de código.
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
