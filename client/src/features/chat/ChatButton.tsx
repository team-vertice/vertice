import "./ChatButton.css";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { closeChat } from "@/lib/chat/client";
import { CHAT_SIDE_CLASS, useChat } from "@/stores/chat";
import { openWindowAt } from "./ChatWindow";
import { useButtonDrag } from "./useButtonDrag";

/**
 * Floating button that opens and closes the drawer, with the unread counter. It can
 * be dragged: it sticks to the edge closest to where it is dropped — whichever
 * of the four — and the drawer opens from there. Pulled out of the window, the chat becomes
 * detached in its own window, opened where the button was released.
 */
export function ChatButton() {
  const { t } = useTranslation();
  const open = useChat((state) => state.open);
  const unread = useChat((state) => state.unread);
  const side = useChat((state) => state.lado);
  const position = useChat((state) => state.posicao);
  const { toggleChat: toggle, position: place, detach } = useChat.getState();
  const drag = useButtonDrag((drop) => {
    if (!drop.outside) return place(drop.side, drop.position);
    openWindowAt({ x: drop.screenX, y: drop.screenY });
    detach();
  });

  // When stopped, the role is the proportion of the window: it survives resizing. The
  // button never touches the corners (52 px of the button + 16 px of clearance on each side).
  const onSides = side === "esquerda" || side === "direita";
  const style =
    drag.position ??
    (onSides
      ? { top: `calc(${position} * (100dvh - 84px - var(--topo-da-janela)) + 16px + var(--topo-da-janela))` }
      : { left: `calc(${position} * (100vw - 84px) + 16px)` });

  return (
    <button
      type="button"
      className={`chat-fab side-${CHAT_SIDE_CLASS[side]}${open ? " is-open" : ""}${drag.dragging ? " is-dragging" : ""}`}
      style={style}
      aria-label={open ? t("chat.fab.close") : t("chat.fab.open")}
      aria-pressed={open}
      title={t("chat.fab.hint")}
      data-testid="botao-chat"
      {...drag.handlers}
      onClick={() => {
        if (drag.wasDrag()) return;
        // Closing a reading drawer from outside returns the chat to the room itself.
        if (open) closeChat();
        else toggle();
      }}
    >
      <Icon name="chat" size={22} />
      {unread > 0 && (
        <span className="chat-badge" data-testid="nao-lidas">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}
