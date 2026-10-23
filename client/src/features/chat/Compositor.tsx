import "./Compositor.css";
import { useEffect, useRef, useState } from "react";
import { Icone } from "@/components/Icone";
import { abrirMicrofone } from "@/lib/audio/gravacaoDoMicrofone";
import { enviarArquivo, enviarTexto } from "@/lib/chat/cliente";
import { comecarGravacao, type Gravacao } from "@/lib/chat/gravador";
import { blocoDeCodigoAberto } from "@/lib/chat/markdown";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";

const extensaoDe = (mime: string) => (mime.includes("ogg") ? "ogg" : "webm");

export function Compositor() {
  const [texto, setTexto] = useState("");
  const [gravando, setGravando] = useState<Gravacao | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  // A gravação em curso também numa ref: a limpeza ao desmontar precisa dela,
  // e um efeito que dependesse do estado rodaria a cada troca — cancelando a
  // gravação justo quando a pessoa clica em enviar.
  const emCurso = useRef<Gravacao | null>(null);
  // O servidor já resolveu "conversar" para este socket; aqui só se desenha.
  // No modo local não há exceções e o compositor fica como sempre.
  const salaDoChat = useChat((estado) => estado.sala);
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
  };

  async function gravar() {
    setErro(null);
    try {
      const gravacao = await comecarGravacao(abrirMicrofone);
      emCurso.current = gravacao;
      setGravando(gravacao);
    } catch {
      setErro("Não consegui abrir o microfone para gravar.");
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
        Você não pode enviar mensagens nesta sala.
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
          Cancelar
        </button>
        <button
          type="button"
          className="chat-send"
          data-testid="enviar-gravacao"
          onClick={() => void terminar(true)}
        >
          Enviar voz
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
        title="Anexar arquivo"
        aria-label="Anexar arquivo"
        onClick={() => seletor.current?.click()}
      >
        <Icone nome="clipe" tamanho={18} />
      </button>
      <textarea
        value={texto}
        rows={1}
        maxLength={4000}
        placeholder="Mensagem — aceita markdown e ```código```"
        aria-label="Mensagem"
        data-testid="campo-do-chat"
        onChange={(evento) => setTexto(evento.target.value)}
        onKeyDown={(evento) => {
          // Enter envia; Shift+Enter quebra a linha. Com um ``` aberto, Enter
          // também quebra: está escrevendo um bloco de código.
          if (evento.key === "Enter" && !evento.shiftKey && !blocoDeCodigoAberto(texto)) {
            evento.preventDefault();
            mandar();
          }
        }}
      />
      {texto.trim() ? (
        <button
          type="button"
          className="chat-icon-button is-primary"
          title="Enviar"
          aria-label="Enviar"
          data-testid="enviar-mensagem"
          onClick={mandar}
        >
          <Icone nome="enviar" tamanho={18} />
        </button>
      ) : (
        <button
          type="button"
          className="chat-icon-button"
          title="Gravar mensagem de voz"
          aria-label="Gravar mensagem de voz"
          data-testid="gravar-voz"
          onClick={() => void gravar()}
        >
          <Icone nome="microfone" tamanho={18} />
        </button>
      )}
    </div>
  );
}
