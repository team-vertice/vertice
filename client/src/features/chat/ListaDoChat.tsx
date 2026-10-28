// List of messages shared by the drawer and the text room.
import "./ListaDoChat.css";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { carregarMaisAntigas } from "@/lib/chat/cliente";
import { pedirPessoas } from "@/lib/salas/pessoas";
import { useChat } from "@/stores/chat";
import { ItemDoChat } from "./ItemDoChat";

/**
 * The list of those who view the channel is the source of the mentions (the green in the text and the
 * autocomplete). Requested once per open chat; the server returns it immediately and
 * then keep it updated. Ordering again is cheap: the store ignores the repeat order.
 */
function useDiretorioDoChat(): void {
  const room = useChat((state) => state.sala);
  useEffect(() => {
    if (room) pedirPessoas(room);
  }, [room]);
}

export function Pendentes() {
  const pendentes = useChat((state) => state.pendentes);
  const descartar = useChat((state) => state.descartarPendente);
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
  const { t } = useTranslation();
  const messages = useChat((state) => state.mensagens);
  const temMais = useChat((state) => state.temMais);
  const carregando = useChat((state) => state.carregando);
  useDiretorioDoChat();
  const list = useRef<HTMLDivElement>(null);
  const ultima = messages.at(-1)?.id;
  const colado = useRef(true);

  // New message scrolls to the end only if the person was already there: reading
  // the history, it is not torn from its place.
  useLayoutEffect(() => {
    const caixa = list.current;
    if (caixa && colado.current) caixa.scrollTop = caixa.scrollHeight;
  }, [ultima]);

  return (
    <div
      ref={list}
      className="chat-list"
      data-testid="lista-do-chat"
      onScroll={(event) => {
        const caixa = event.currentTarget;
        colado.current = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 40;
      }}
    >
      {temMais && (
        <button type="button" className="chat-more" disabled={carregando} onClick={carregarMaisAntigas}>
          {carregando ? t("chat.list.loading") : t("chat.list.older")}
        </button>
      )}
      {!messages.length && !carregando && (
        <p className="chat-empty">{t("chat.list.empty")}</p>
      )}
      {messages.map((message) => (
        <ItemDoChat key={message.id} mensagem={message} />
      ))}
      <Pendentes />
    </div>
  );
}

export function Fixados() {
  const { t } = useTranslation();
  const fixados = useChat((state) => state.fixados);
  useDiretorioDoChat();
  return (
    <div className="chat-list" data-testid="lista-de-fixados">
      {!fixados.length && (
        <p className="chat-empty">{t("chat.list.pinnedEmpty")}</p>
      )}
      {fixados.map((message) => (
        <ItemDoChat key={message.id} mensagem={message} />
      ))}
    </div>
  );
}
