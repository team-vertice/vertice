// Lista de mensagens compartilhada pela gaveta e pela sala de texto.
import "./ListaDoChat.css";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { carregarMaisAntigas } from "@/lib/chat/cliente";
import { pedirPessoas } from "@/lib/salas/pessoas";
import { useChat } from "@/stores/chat";
import { ItemDoChat } from "./ItemDoChat";

/**
 * A lista de quem enxerga o canal é a fonte das menções (o verde no texto e o
 * autocompletar). Pedida uma vez por chat aberto; o servidor devolve na hora e
 * depois mantém atualizada. Pedir de novo é barato: a store ignora o repetido.
 */
function useDiretorioDoChat(): void {
  const sala = useChat((estado) => estado.sala);
  useEffect(() => {
    if (sala) pedirPessoas(sala);
  }, [sala]);
}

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
  const { t } = useTranslation();
  const mensagens = useChat((estado) => estado.mensagens);
  const temMais = useChat((estado) => estado.temMais);
  const carregando = useChat((estado) => estado.carregando);
  useDiretorioDoChat();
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
          {carregando ? t("chat.list.loading") : t("chat.list.older")}
        </button>
      )}
      {!mensagens.length && !carregando && (
        <p className="chat-empty">{t("chat.list.empty")}</p>
      )}
      {mensagens.map((mensagem) => (
        <ItemDoChat key={mensagem.id} mensagem={mensagem} />
      ))}
      <Pendentes />
    </div>
  );
}

export function Fixados() {
  const { t } = useTranslation();
  const fixados = useChat((estado) => estado.fixados);
  useDiretorioDoChat();
  return (
    <div className="chat-list" data-testid="lista-de-fixados">
      {!fixados.length && (
        <p className="chat-empty">{t("chat.list.pinnedEmpty")}</p>
      )}
      {fixados.map((mensagem) => (
        <ItemDoChat key={mensagem.id} mensagem={mensagem} />
      ))}
    </div>
  );
}
