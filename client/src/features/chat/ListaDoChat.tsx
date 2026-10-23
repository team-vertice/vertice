// Lista de mensagens compartilhada pela gaveta e pela sala de texto.
import "./ListaDoChat.css";
import { useLayoutEffect, useRef } from "react";
import { carregarMaisAntigas } from "@/lib/chat/cliente";
import { useChat } from "@/stores/chat";
import { ItemDoChat } from "./ItemDoChat";

export function Pendentes() {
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

export function Mensagens() {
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

export function Fixados() {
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
