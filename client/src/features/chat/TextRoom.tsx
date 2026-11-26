import "./TextRoom.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { TabBar } from "@/components/TabBar";
import { closeTextRoom } from "@/lib/chat/client";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { Compositor } from "./Composer";
import { PinnedMessages, Messages } from "./ChatList";
import { VisualizadorDeImagem } from "./ImageViewer";
import { useFileDrag } from "./useFileDrag";

/**
 * Text-only room: the chat takes center stage instead of the voice stage. The conversation
 * is the same as the drawer (same store, same history) and the room permissions
 * are still valid — `conversar` negated hides the composer in `Compositor`.
 *
 * The little ball in the corner opens whoever views the channel to a drawer similar to the chat box.
 */
export function SalaDeTexto() {
  const { t } = useTranslation();
  const room = useCall((state) => state.textRoom);
  const aba = useChat((state) => state.tab);
  const quantosPinnedMessages = useChat((state) => state.pinned.length);
  const notice = useChat((state) => state.notice);
  const { selectTab: escolherAba, setNotice: definirAviso } = useChat.getState();
  const { arrastando, props } = useFileDrag();
  const area = useRef<HTMLElement>(null);
  // The chat is shared with the drawer: "people" only exists there, so here the
  // conversation remains the default tab.
  const abaDaSala = aba === "pinned" ? "pinned" : "messages";
  // The viewer opens in the document from here (in the highlighted window is another).
  const [documento, setDocumento] = useState<Document | null>(null);
  useLayoutEffect(() => setDocumento(area.current?.ownerDocument ?? document), []);

  useEffect(() => {
    if (!notice) return;
    const relogio = window.setTimeout(() => definirAviso(null), 4000);
    return () => clearTimeout(relogio);
  }, [notice, definirAviso]);

  if (!room) return null;

  return (
    <section
      ref={area}
      className="sala-texto-area"
      aria-label={t("chat.textRoom.aria", { nome: room.name })}
      data-testid="sala-de-texto"
      {...props}
    >
      <div className="sala-texto">
        <header className="sala-texto__topo">
          <span className="sala-texto__icone" aria-hidden="true">
            ✎
          </span>
          <div className="sala-texto__identidade">
            <strong>{room.name}</strong>
            <small>
              {t("chat.textRoom.subtitle")} · <code>{room.code}</code>
            </small>
          </div>
          <button
            type="button"
            className="chat-icon-button"
            title={t("chat.textRoom.close")}
            aria-label={t("chat.textRoom.close")}
            data-testid="fechar-sala-de-texto"
            onClick={() => closeTextRoom()}
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="sala-texto__abas">
          <TabBar
            items={[
              {
                id: "messages" as const,
                label: t("chat.textRoom.messages"),
                testId: "aba-mensagens",
              },
              {
                id: "pinned" as const,
                label: (
                  <>
                    {t("chat.textRoom.pinned")}
                    {quantosPinnedMessages ? ` · ${quantosPinnedMessages}` : ""}
                  </>
                ),
                testId: "aba-fixados",
              },
            ]}
            value={abaDaSala}
            onChange={escolherAba}
          />
        </div>

        {notice && (
          <p className="chat-notice" role="status">
            {notice}
          </p>
        )}

        {abaDaSala === "messages" ? <Messages /> : <PinnedMessages />}
        {abaDaSala === "messages" && <Compositor />}

        {arrastando && (
          <div className="chat-drop">{t("chat.textRoom.drop")}</div>
        )}
        {documento && <VisualizadorDeImagem documento={documento} />}
      </div>

    </section>
  );
}
