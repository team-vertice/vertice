// List of messages shared by the drawer and the text room.
import "./ChatList.css";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { loadOlder } from "@/lib/chat/client";
import { requestPeople } from "@/lib/rooms/people";
import { useChat } from "@/stores/chat";
import { ItemDoChat } from "./ChatItem";

/**
 * The list of those who view the channel is the source of the mentions (the green in the text and the
 * autocomplete). Requested once per open chat; the server returns it immediately and
 * then keeps it updated. Ordering again is cheap: the store ignores the repeated order.
 */
function useChatDirectory(): void {
  const room = useChat((state) => state.room);
  useEffect(() => {
    if (room) requestPeople(room);
  }, [room]);
}

export function PendingMessages() {
  const pending = useChat((state) => state.pending);
  const discard = useChat((state) => state.discardPending);
  return (
    <>
      {pending.map((item) => (
        <div className="chat-pending" key={item.idLocal} data-testid="envio-pendente">
          <span className="chat-file-name">{item.label}</span>
          {item.error ? (
            <>
              <small className="chat-pending-error">{item.error}</small>
              <button type="button" className="chat-ghost" onClick={() => discard(item.idLocal)}>
                ok
              </button>
            </>
          ) : (
            <progress value={item.progress ?? undefined} max={1} />
          )}
        </div>
      ))}
    </>
  );
}

export function Messages() {
  const { t } = useTranslation();
  const messages = useChat((state) => state.messages);
  const hasMore = useChat((state) => state.hasMore);
  const loading = useChat((state) => state.loading);
  useChatDirectory();
  const list = useRef<HTMLDivElement>(null);
  const last = messages.at(-1)?.id;
  const atBottom = useRef(true);

  // New message scrolls to the end only if the person was already there: reading
  // the history, it is not torn from its place.
  useLayoutEffect(() => {
    const box = list.current;
    if (box && atBottom.current) box.scrollTop = box.scrollHeight;
  }, [last]);

  return (
    <div
      ref={list}
      className="chat-list"
      data-testid="lista-do-chat"
      onScroll={(event) => {
        const box = event.currentTarget;
        atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
      }}
    >
      {hasMore && (
        <button type="button" className="chat-more" disabled={loading} onClick={loadOlder}>
          {loading ? t("chat.list.loading") : t("chat.list.older")}
        </button>
      )}
      {!messages.length && !loading && (
        <p className="chat-empty">{t("chat.list.empty")}</p>
      )}
      {messages.map((message) => (
        <ItemDoChat key={message.id} mensagem={message} />
      ))}
      <PendingMessages />
    </div>
  );
}

export function PinnedMessages() {
  const { t } = useTranslation();
  const pinned = useChat((state) => state.pinned);
  useChatDirectory();
  return (
    <div className="chat-list" data-testid="lista-de-fixados">
      {!pinned.length && (
        <p className="chat-empty">{t("chat.list.pinnedEmpty")}</p>
      )}
      {pinned.map((message) => (
        <ItemDoChat key={message.id} mensagem={message} />
      ))}
    </div>
  );
}
