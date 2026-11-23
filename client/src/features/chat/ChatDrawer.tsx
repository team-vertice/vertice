import "./ChatDrawer.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { closeChat, requestHistory } from "@/lib/chat/client";
import { entrarNaSala } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { Compositor } from "./Composer";
import { ListaDePessoas } from "./PeopleList";
import { Fixados, Mensagens } from "./ChatList";
import { VisualizadorDeImagem } from "./ImageViewer";
import { useFileDrag } from "./useFileDrag";

/**
 * The chat drawer. `destacada` is the same drawer drawn in its own window
 * (see JanelaDoChat): occupies the entire window and replaces "highlight" with "back".
 */
export function GavetaDoChat({ destacada = false }: { destacada?: boolean }) {
  const { t } = useTranslation();
  const aberto = useChat((state) => state.aberto) || destacada;
  const aba = useChat((state) => state.aba);
  const quantosFixados = useChat((state) => state.fixados.length);
  const notice = useChat((state) => state.aviso);
  const lado = useChat((state) => state.lado);
  const deFora = useChat((state) => state.deFora);
  const codigoLido = useChat((state) => state.sala);
  const nomeDaSalaLida = useCall(
    (state) =>
      state.salas.find((s) => s.code === codigoLido)?.name ?? codigoLido,
  );
  const { escolherAba, definirAviso, destacar, recolher } = useChat.getState();
  // Those who only read from the outside also stop reading when closing.
  const close = closeChat;
  const { arrastando, props: gestos } = useFileDrag();
  const gaveta = useRef<HTMLElement>(null);
  // The viewer opens in the drawer document: in the highlighted window, it is hers.
  const [documento, setDocumento] = useState<Document | null>(null);
  useLayoutEffect(
    () => setDocumento(gaveta.current?.ownerDocument ?? document),
    [],
  );

  // Esc closes the drawer in the app. Not in the highlighted window: the X is the one who closes it there
  // from the window itself, and the document is another.
  useEffect(() => {
    if (!aberto || destacada) return;
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeChat();
    };
    const doc = gaveta.current?.ownerDocument ?? document;
    doc.addEventListener("keydown", aoTeclar);
    return () => doc.removeEventListener("keydown", aoTeclar);
  }, [aberto, destacada]);

  useEffect(() => {
    if (!notice) return;
    const relogio = window.setTimeout(() => definirAviso(null), 4000);
    return () => clearTimeout(relogio);
  }, [notice, definirAviso]);

  // Safety net: the brand closes the drawer without dropping the call, and a
  // window/room change may leave the chat unbound. Opening it while a voice
  // room is active must always show that room's messages, pinned and people.
  useEffect(() => {
    if (!aberto) return;
    const chat = useChat.getState();
    const voz = useCall.getState().sala?.code ?? null;
    if (!chat.sala && voz) {
      chat.entrarNaSala(voz);
      requestHistory();
    }
  }, [aberto]);

  return (
    <aside
      ref={gaveta}
      className={`chat-drawer ${destacada ? "is-detached" : `lado-${lado}`}${aberto ? " is-open" : ""}${arrastando ? " is-dropping" : ""}`}
      aria-label={t("chat.drawer.aria")}
      aria-hidden={!aberto}
      data-testid="gaveta-do-chat"
      {...gestos}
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
            {t("chat.drawer.messages")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "fixados"}
            data-testid="aba-fixados"
            onClick={() => escolherAba("fixados")}
          >
            {t("chat.drawer.pinned")}
            {quantosFixados ? ` · ${quantosFixados}` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "pessoas"}
            data-testid="aba-pessoas"
            onClick={() => escolherAba("pessoas")}
          >
            {t("chat.drawer.users")}
          </button>
        </div>
        <div className="chat-header-actions">
          {destacada ? (
            <button
              type="button"
              className="chat-icon-button"
              title={t("chat.drawer.back")}
              aria-label={t("chat.drawer.back")}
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
                title={t("chat.drawer.detach")}
                aria-label={t("chat.drawer.detach")}
                data-testid="destacar-chat"
                onClick={destacar}
              >
                <Icone nome="expandir" tamanho={18} />
              </button>
              <button
                type="button"
                className="chat-icon-button"
                aria-label={t("chat.drawer.close")}
                onClick={close}
              >
                <Icone nome="fechar" tamanho={18} />
              </button>
            </>
          )}
        </div>
      </header>
      {notice && (
        <p className="chat-notice" role="status">
          {notice}
        </p>
      )}
      {aba === "mensagens" && <Mensagens />}
      {aba === "fixados" && <Fixados />}
      {aba === "pessoas" && codigoLido && <ListaDePessoas code={codigoLido} />}
      {aba === "mensagens" && deFora && (
        // Those who read from outside also write; it's just not on the voice call.
        <div className="chat-outside" data-testid="chat-fora-da-chamada">
          <span>
            <Trans
              i18nKey="chat.drawer.outside"
              values={{ sala: nomeDaSalaLida }}
              components={{ b: <b /> }}
            />
          </span>
          <button
            type="button"
            className="chat-join"
            onClick={() => codigoLido && entrarNaSala(codigoLido)}
          >
            {t("chat.drawer.join")}
          </button>
        </div>
      )}
      {aba === "mensagens" && <Compositor />}
      {arrastando && (
        <div className="chat-drop">{t("chat.drawer.drop")}</div>
      )}
      {documento && <VisualizadorDeImagem documento={documento} />}
    </aside>
  );
}
