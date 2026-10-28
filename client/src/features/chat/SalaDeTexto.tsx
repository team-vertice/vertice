import "./SalaDeTexto.css";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { fecharSalaDeTexto } from "@/lib/chat/cliente";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { Compositor } from "./Compositor";
import { GavetaDePessoas } from "./GavetaDePessoas";
import { useOnlineNoCanal } from "./ListaDePessoas";
import { Fixados, Mensagens } from "./ListaDoChat";
import { VisualizadorDeImagem } from "./VisualizadorDeImagem";
import { useArrasteDeArquivos } from "./useArrasteDeArquivos";

/**
 * Text-only room: the chat takes center stage instead of the voice stage. The conversation
 * is the same as the drawer (same store, same history) and the room permissions
 * are still valid — `conversar` negated hides the composer in `Compositor`.
 *
 * The little ball in the corner opens whoever views the channel to a drawer similar to the chat box.
 */
export function SalaDeTexto() {
  const { t } = useTranslation();
  const sala = useChamada((estado) => estado.salaDeTexto);
  const aba = useChat((estado) => estado.aba);
  const quantosFixados = useChat((estado) => estado.fixados.length);
  const aviso = useChat((estado) => estado.aviso);
  const { escolherAba, definirAviso } = useChat.getState();
  const { arrastando, props } = useArrasteDeArquivos();
  const area = useRef<HTMLElement>(null);
  const [pessoasAberto, setPessoasAberto] = useState(false);
  const fecharPessoas = useCallback(() => setPessoasAberto(false), []);
  const code = sala?.code ?? "";
  const online = useOnlineNoCanal(code || null);
  // The chat is shared with the drawer: "people" only exists there, so here the
  // conversation remains the default tab.
  const abaDaSala = aba === "fixados" ? "fixados" : "mensagens";
  // The viewer opens in the document from here (in the highlighted window is another).
  const [documento, setDocumento] = useState<Document | null>(null);
  useLayoutEffect(() => setDocumento(area.current?.ownerDocument ?? document), []);

  useEffect(() => {
    if (!aviso) return;
    const relogio = window.setTimeout(() => definirAviso(null), 4000);
    return () => clearTimeout(relogio);
  }, [aviso, definirAviso]);

  if (!sala) return null;

  return (
    <section
      ref={area}
      className="sala-texto-area"
      aria-label={t("chat.textRoom.aria", { nome: sala.name })}
      data-testid="sala-de-texto"
      {...props}
    >
      <div className="sala-texto">
        <header className="sala-texto__topo">
          <span className="sala-texto__icone" aria-hidden="true">
            ✎
          </span>
          <div className="sala-texto__identidade">
            <strong>{sala.name}</strong>
            <small>
              {t("chat.textRoom.subtitle")} · <code>{sala.code}</code>
            </small>
          </div>
          <button
            type="button"
            className="chat-icon-button"
            title={t("chat.textRoom.close")}
            aria-label={t("chat.textRoom.close")}
            data-testid="fechar-sala-de-texto"
            onClick={() => fecharSalaDeTexto()}
          >
            <Icone nome="fechar" tamanho={18} />
          </button>
        </header>

        <div className="sala-texto__abas">
          <div className="chat-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={abaDaSala === "mensagens"}
              data-testid="aba-mensagens"
              onClick={() => escolherAba("mensagens")}
            >
              {t("chat.textRoom.messages")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={abaDaSala === "fixados"}
              data-testid="aba-fixados"
              onClick={() => escolherAba("fixados")}
            >
              {t("chat.textRoom.pinned")}
              {quantosFixados ? ` · ${quantosFixados}` : ""}
            </button>
          </div>
        </div>

        {aviso && (
          <p className="chat-notice" role="status">
            {aviso}
          </p>
        )}

        {abaDaSala === "mensagens" ? <Mensagens /> : <Fixados />}
        {abaDaSala === "mensagens" && <Compositor />}

        <button
          type="button"
          className={`people-fab${pessoasAberto ? " is-open" : ""}`}
          aria-label={t("chat.textRoom.seeChannel")}
          aria-pressed={pessoasAberto}
          title={t("chat.textRoom.seeChannel")}
          data-testid="botao-pessoas-do-canal"
          onClick={() => setPessoasAberto((aberto) => !aberto)}
        >
          <Icone nome="pessoas" tamanho={22} />
          {online > 0 && (
            <span className="chat-badge" data-testid="pessoas-online">
              {online > 99 ? "99+" : online}
            </span>
          )}
        </button>

        {arrastando && (
          <div className="chat-drop">{t("chat.textRoom.drop")}</div>
        )}
        {documento && <VisualizadorDeImagem documento={documento} />}
      </div>

      <GavetaDePessoas code={sala.code} aberta={pessoasAberto} aoFechar={fecharPessoas} />
    </section>
  );
}
