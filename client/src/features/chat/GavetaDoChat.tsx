import "./GavetaDoChat.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icone } from "@/components/Icone";
import { carregarMaisAntigas, enviarArquivo, fecharChat } from "@/lib/chat/cliente";
import { entrarNaSala } from "@/lib/runtime";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { Compositor } from "./Compositor";
import { ItemDoChat } from "./ItemDoChat";
import { VisualizadorDeImagem } from "./VisualizadorDeImagem";

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/**
 * Print colado (Print Screen, ferramenta de captura) chega como "image.png",
 * sem nome de verdade: ganha um com o horário, para não virar uma fila de
 * "image.png" iguais no chat. Arquivo copiado com nome próprio mantém o dele.
 */
function nomeDoColado(arquivo: File): string {
  if (arquivo.name && !/^image\.[a-z0-9]+$/i.test(arquivo.name)) return arquivo.name;
  const d = new Date();
  const quando = [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]
    .map(doisDigitos)
    .join("-");
  const extensao = arquivo.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
  return `print-${quando}.${extensao}`;
}

function Pendentes() {
  const pendentes = useChat((estado) => estado.pendentes);
  const descartar = useChat((estado) => estado.descartarPendente);
  return (
    <>
      {pendentes.map((pendente) => (
        <div className="chat-pending" key={pendente.idLocal} data-testid="envio-pendente">
          <span className="chat-file-name">{pendente.rotulo}</span>
          {pendente.erro ? (
            <>
              <small className="chat-pending-error">{pendente.erro}</small>
              <button type="button" className="chat-ghost" onClick={() => descartar(pendente.idLocal)}>
                ok
              </button>
            </>
          ) : (
            <progress value={pendente.progresso ?? undefined} max={1} />
          )}
        </div>
      ))}
    </>
  );
}

function Mensagens() {
  const mensagens = useChat((estado) => estado.mensagens);
  const temMais = useChat((estado) => estado.temMais);
  const carregando = useChat((estado) => estado.carregando);
  const lista = useRef<HTMLDivElement>(null);
  const ultima = mensagens.at(-1)?.id;
  const colado = useRef(true);

  // Mensagem nova rola para o fim só se a pessoa já estava lá embaixo: lendo
  // o histórico, ela não é arrancada do lugar.
  useLayoutEffect(() => {
    const caixa = lista.current;
    if (caixa && colado.current) caixa.scrollTop = caixa.scrollHeight;
  }, [ultima]);

  return (
    <div
      ref={lista}
      className="chat-list"
      data-testid="lista-do-chat"
      onScroll={(evento) => {
        const caixa = evento.currentTarget;
        colado.current = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 40;
      }}
    >
      {temMais && (
        <button type="button" className="chat-more" disabled={carregando} onClick={carregarMaisAntigas}>
          {carregando ? "carregando…" : "mensagens anteriores"}
        </button>
      )}
      {!mensagens.length && !carregando && (
        <p className="chat-empty">Nada por aqui ainda. Diga oi!</p>
      )}
      {mensagens.map((mensagem) => (
        <ItemDoChat key={mensagem.id} mensagem={mensagem} />
      ))}
      <Pendentes />
    </div>
  );
}

function Fixados() {
  const fixados = useChat((estado) => estado.fixados);
  return (
    <div className="chat-list" data-testid="lista-de-fixados">
      {!fixados.length && (
        <p className="chat-empty">
          Nada fixado. Fixe uma mensagem pelo alfinete — fixados não expiram.
        </p>
      )}
      {fixados.map((mensagem) => (
        <ItemDoChat key={mensagem.id} mensagem={mensagem} />
      ))}
    </div>
  );
}

/**
 * A gaveta do chat. `destacada` é a mesma gaveta desenhada numa janela própria
 * (ver JanelaDoChat): ocupa a janela inteira e troca "destacar" por "voltar".
 */
export function GavetaDoChat({ destacada = false }: { destacada?: boolean }) {
  const aberto = useChat((estado) => estado.aberto) || destacada;
  const aba = useChat((estado) => estado.aba);
  const quantosFixados = useChat((estado) => estado.fixados.length);
  const aviso = useChat((estado) => estado.aviso);
  const lado = useChat((estado) => estado.lado);
  const deFora = useChat((estado) => estado.deFora);
  const codigoLido = useChat((estado) => estado.sala);
  const nomeDaSalaLida = useChamada((estado) => estado.salas.find((s) => s.code === codigoLido)?.name ?? codigoLido);
  const { escolherAba, definirAviso, destacar, recolher } = useChat.getState();
  // Quem só lê de fora também deixa de ler ao fechar.
  const fechar = fecharChat;
  const [arrastando, setArrastando] = useState(false);
  const gaveta = useRef<HTMLElement>(null);
  // O visualizador abre no documento da gaveta: na janela destacada, é o dela.
  const [documento, setDocumento] = useState<Document | null>(null);
  useLayoutEffect(() => setDocumento(gaveta.current?.ownerDocument ?? document), []);

  // Esc fecha a gaveta no app. Na janela destacada não: lá quem fecha é o X
  // da própria janela, e o documento é outro.
  useEffect(() => {
    if (!aberto || destacada) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") fecharChat();
    };
    const documento = gaveta.current?.ownerDocument ?? document;
    documento.addEventListener("keydown", aoTeclar);
    return () => documento.removeEventListener("keydown", aoTeclar);
  }, [aberto, destacada]);

  useEffect(() => {
    if (!aviso) return;
    const relogio = window.setTimeout(() => definirAviso(null), 4000);
    return () => clearTimeout(relogio);
  }, [aviso, definirAviso]);

  return (
    <aside
      ref={gaveta}
      className={`chat-drawer ${destacada ? "is-detached" : `lado-${lado}`}${aberto ? " is-open" : ""}${arrastando ? " is-dropping" : ""}`}
      aria-label="Chat da sala"
      aria-hidden={!aberto}
      data-testid="gaveta-do-chat"
      onDragOver={(evento) => {
        if (!evento.dataTransfer.types.includes("Files")) return;
        evento.preventDefault();
        setArrastando(true);
      }}
      onDragLeave={(evento) => {
        if (!evento.currentTarget.contains(evento.relatedTarget as Node)) setArrastando(false);
      }}
      onDrop={(evento) => {
        evento.preventDefault();
        setArrastando(false);
        for (const arquivo of evento.dataTransfer.files) void enviarArquivo(arquivo, arquivo.name);
      }}
      // Ctrl+V com imagem (ou print) copiada: vai como anexo. Só texto na
      // área de transferência segue o caminho normal, para a caixa de mensagem.
      onPaste={(evento) => {
        const arquivos = [...evento.clipboardData.files];
        if (!arquivos.length) return;
        evento.preventDefault();
        for (const arquivo of arquivos) void enviarArquivo(arquivo, nomeDoColado(arquivo));
      }}
    >
      <header className="chat-header">
        <div className="chat-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={aba === "mensagens"}
            data-testid="aba-mensagens"
            onClick={() => escolherAba("mensagens")}
          >
            Mensagens
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "fixados"}
            data-testid="aba-fixados"
            onClick={() => escolherAba("fixados")}
          >
            Fixados{quantosFixados ? ` · ${quantosFixados}` : ""}
          </button>
        </div>
        <div className="chat-header-actions">
          {destacada ? (
            <button
              type="button"
              className="chat-icon-button"
              title="Voltar para a janela do app"
              aria-label="Voltar para a janela do app"
              data-testid="recolher-chat"
              onClick={recolher}
            >
              <Icone nome="reduzir" tamanho={18} />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="chat-icon-button"
                title="Abrir o chat numa janela separada"
                aria-label="Abrir o chat numa janela separada"
                data-testid="destacar-chat"
                onClick={destacar}
              >
                <Icone nome="expandir" tamanho={18} />
              </button>
              <button type="button" className="chat-icon-button" aria-label="Fechar chat" onClick={fechar}>
                <Icone nome="fechar" tamanho={18} />
              </button>
            </>
          )}
        </div>
      </header>
      {aviso && <p className="chat-notice" role="status">{aviso}</p>}
      {aba === "mensagens" ? <Mensagens /> : <Fixados />}
      {aba === "mensagens" && deFora && (
        // Quem lê de fora escreve também; só não está na chamada de voz.
        <div className="chat-outside" data-testid="chat-fora-da-chamada">
          <span>
            Você está fora da chamada de <b>{nomeDaSalaLida}</b>.
          </span>
          <button type="button" className="chat-join" onClick={() => codigoLido && entrarNaSala(codigoLido)}>
            Entrar na sala
          </button>
        </div>
      )}
      {aba === "mensagens" && <Compositor />}
      {arrastando && <div className="chat-drop">Solte para enviar</div>}
      {documento && <VisualizadorDeImagem documento={documento} />}
    </aside>
  );
}
