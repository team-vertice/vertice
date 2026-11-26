import "./ChatDrawer.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { TabBar } from "@/components/TabBar";
import { closeChat, requestHistory } from "@/lib/chat/client";
import { joinRoom } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { Compositor } from "./Composer";
import { ListaDePessoas } from "./PeopleList";
import { PinnedMessages, Messages } from "./ChatList";
import { VisualizadorDeImagem } from "./ImageViewer";
import { useFileDrag } from "./useFileDrag";

/**
 * The chat drawer. `destacada` is the same drawer drawn in its own window
 * (see ChatWindow): occupies the entire window and replaces "highlight" with "back".
 */
export function GavetaDoChat({ destacada = false }: { destacada?: boolean }) {
  const { t } = useTranslation();
  const aberto = useChat((state) => state.open) || destacada;
  const aba = useChat((state) => state.tab);
  const quantosPinnedMessages = useChat((state) => state.pinned.length);
  const notice = useChat((state) => state.notice);
  const lado = useChat((state) => state.lado);
  const deFora = useChat((state) => state.outside);
  const codigoLido = useChat((state) => state.room);
  const nomeDaSalaLida = useCall(
    (state) =>
      state.rooms.find((s) => s.code === codigoLido)?.name ?? codigoLido,
  );
  const { selectTab: escolherAba, setNotice: definirAviso, detach: destacar, collapse: recolher } = useChat.getState();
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
    const voz = useCall.getState().room?.code ?? null;
    if (!chat.room && voz) {
      chat.joinRoom(voz);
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
        <TabBar
          items={[
            {
              id: "messages" as const,
              label: t("chat.drawer.messages"),
              testId: "aba-mensagens",
            },
            {
              id: "pinned" as const,
              label: (
                <>
                  {t("chat.drawer.pinned")}
                  {quantosPinnedMessages ? ` · ${quantosPinnedMessages}` : ""}
                </>
              ),
              testId: "aba-fixados",
            },
            {
              id: "people" as const,
              label: t("chat.drawer.users"),
              testId: "aba-pessoas",
            },
          ]}
          value={aba}
          onChange={escolherAba}
        />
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
              <Icon name="collapse" size={18} />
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
                <Icon name="expand" size={18} />
              </button>
              <button
                type="button"
                className="chat-icon-button"
                aria-label={t("chat.drawer.close")}
                onClick={close}
              >
                <Icon name="close" size={18} />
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
      {aba === "messages" && <Messages />}
      {aba === "pinned" && <PinnedMessages />}
      {aba === "people" && codigoLido && <ListaDePessoas code={codigoLido} />}
      {aba === "messages" && deFora && (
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
            onClick={() => codigoLido && joinRoom(codigoLido)}
          >
            {t("chat.drawer.join")}
          </button>
        </div>
      )}
      {aba === "messages" && <Compositor />}
      {arrastando && (
        <div className="chat-drop">{t("chat.drawer.drop")}</div>
      )}
      {documento && <VisualizadorDeImagem documento={documento} />}
    </aside>
  );
}
