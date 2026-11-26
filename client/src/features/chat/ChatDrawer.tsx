import "./ChatDrawer.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { TabBar } from "@/components/TabBar";
import { closeChat, requestHistory } from "@/lib/chat/client";
import { joinRoom } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { CHAT_SIDE_CLASS, useChat } from "@/stores/chat";
import { Composer } from "./Composer";
import { PeopleList } from "./PeopleList";
import { PinnedMessages, Messages } from "./ChatList";
import { ImageViewer } from "./ImageViewer";
import { useFileDrag } from "./useFileDrag";

/**
 * The chat drawer. `detached` is the same drawer drawn in its own window
 * (see ChatWindow): occupies the entire window and replaces "highlight" with "back".
 */
export function ChatDrawer({ detached = false }: { detached?: boolean }) {
  const { t } = useTranslation();
  const open = useChat((state) => state.open) || detached;
  const tab = useChat((state) => state.tab);
  const pinnedCount = useChat((state) => state.pinned.length);
  const notice = useChat((state) => state.notice);
  const side = useChat((state) => state.lado);
  const outside = useChat((state) => state.outside);
  const readCode = useChat((state) => state.room);
  const readRoomName = useCall(
    (state) =>
      state.rooms.find((s) => s.code === readCode)?.name ?? readCode,
  );
  const { selectTab, setNotice, detach, collapse } = useChat.getState();
  // Those who only read from the outside also stop reading when closing.
  const closeDrawer = closeChat;
  const { dragging, handlers: dragHandlers } = useFileDrag();
  const drawer = useRef<HTMLElement>(null);
  // The viewer opens in the drawer document: in the highlighted window, it is hers.
  const [targetDocument, setDocumento] = useState<Document | null>(null);
  useLayoutEffect(
    () => setDocumento(drawer.current?.ownerDocument ?? document),
    [],
  );

  // Esc closes the drawer in the app. Not in the highlighted window: the X is the one who closes it there
  // from the window itself, and the document is another.
  useEffect(() => {
    if (!open || detached) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeChat();
    };
    const doc = drawer.current?.ownerDocument ?? document;
    doc.addEventListener("keydown", onKeyDown);
    return () => doc.removeEventListener("keydown", onKeyDown);
  }, [open, detached]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  // Safety net: the brand closes the drawer without dropping the call, and a
  // window/room change may leave the chat unbound. Opening it while a voice
  // room is active must always show that room's messages, pinned and people.
  useEffect(() => {
    if (!open) return;
    const chat = useChat.getState();
    const voiceRoom = useCall.getState().room?.code ?? null;
    if (!chat.room && voiceRoom) {
      chat.joinRoom(voiceRoom);
      requestHistory();
    }
  }, [open]);

  return (
    <aside
      ref={drawer}
      className={`chat-drawer ${detached ? "is-detached" : `side-${CHAT_SIDE_CLASS[side]}`}${open ? " is-open" : ""}${dragging ? " is-dropping" : ""}`}
      aria-label={t("chat.drawer.aria")}
      aria-hidden={!open}
      data-testid="gaveta-do-chat"
      {...dragHandlers}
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
                  {pinnedCount ? ` · ${pinnedCount}` : ""}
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
          value={tab}
          onChange={selectTab}
        />
        <div className="chat-header-actions">
          {detached ? (
            <button
              type="button"
              className="chat-icon-button"
              title={t("chat.drawer.back")}
              aria-label={t("chat.drawer.back")}
              data-testid="collapse-chat"
              onClick={collapse}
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
                data-testid="detach-chat"
                onClick={detach}
              >
                <Icon name="expand" size={18} />
              </button>
              <button
                type="button"
                className="chat-icon-button"
                aria-label={t("chat.drawer.close")}
                onClick={closeDrawer}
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
      {tab === "messages" && <Messages />}
      {tab === "pinned" && <PinnedMessages />}
      {tab === "people" && readCode && <PeopleList code={readCode} />}
      {tab === "messages" && outside && (
        // Those who read from outside also write; it's just not on the voice call.
        <div className="chat-outside" data-testid="chat-fora-da-chamada">
          <span>
            <Trans
              i18nKey="chat.drawer.outside"
              values={{ sala: readRoomName }}
              components={{ b: <b /> }}
            />
          </span>
          <button
            type="button"
            className="chat-join"
            onClick={() => readCode && joinRoom(readCode)}
          >
            {t("chat.drawer.join")}
          </button>
        </div>
      )}
      {tab === "messages" && <Composer />}
      {dragging && (
        <div className="chat-drop">{t("chat.drawer.drop")}</div>
      )}
      {targetDocument && <ImageViewer targetDocument={targetDocument} />}
    </aside>
  );
}
