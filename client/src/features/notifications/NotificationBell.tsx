import { useEffect, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";
import {
  unreadCount,
  useNotifications,
  type AppNotification,
} from "@/stores/notifications";
import { IoNotificationsOutline } from "react-icons/io5";

const kindKey = {
  attention: "attention",
  message: "message",
  mention: "mention",
} as const;
import { PiVibrate } from "react-icons/pi";

/**
 * Bell in the top bar: opens the in-app notification center. It exists on the
 * web too, not only in the Capacitor app.
 */
export function NotificationBell({
  onOpen,
}: {
  onOpen?: (item: AppNotification) => void;
}) {
  const { t } = useTranslation();
  const items = useNotifications((state) => state.items);
  const total = unreadCount(items);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    if (anchor) {
      setAnchor(null);
      return;
    }
    useNotifications.getState().markAllRead();
    setAnchor(event.currentTarget.getBoundingClientRect());
  };

  return (
    <>
      <button
        type="button"
        className={`notification-bell${anchor ? " is-open" : ""}`}
        aria-label={
          total
            ? t("notifications.unreadAria", { count: total })
            : t("notifications.title")
        }
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        title={t("notifications.title")}
        data-testid="notification-bell"
        onClick={toggle}
      >
        <IoNotificationsOutline size={20} />
        {total > 0 && (
          <span className="notification-badge" data-testid="notification-unread">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>
      {anchor ? (
        <NotificationPanel
          anchor={anchor}
          items={items}
          onClose={() => setAnchor(null)}
          onOpen={onOpen}
        />
      ) : null}
    </>
  );
}

function NotificationPanel({
  anchor,
  items,
  onClose,
  onOpen,
}: {
  anchor: DOMRect;
  items: AppNotification[];
  onClose: () => void;
  onOpen?: (item: AppNotification) => void;
}) {
  const { t, i18n } = useTranslation();
  const { painel: panel, estilo } = useFloatingPanel<HTMLDivElement>(
    anchor,
    onClose,
    items.length,
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const time = (when: number) =>
    new Intl.DateTimeFormat(i18n.language, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(when));

  return createPortal(
    <section
      ref={panel}
      className="floating-panel notifications-panel"
      role="dialog"
      aria-label={t("notifications.title")}
      style={estilo}
      data-testid="notifications-panel"
    >
      <header className="notifications-header">
        <h3>{t("notifications.title")}</h3>
        <button
          type="button"
          className="notifications-clear"
          data-testid="clear-notifications"
          disabled={!items.length}
          onClick={() => useNotifications.getState().clear()}
        >
          {t("notifications.clear")}
        </button>
      </header>

      {items.length === 0 ? (
        <p className="notifications-empty" data-testid="notifications-empty">
          {t("notifications.empty")}
        </p>
      ) : (
        <ul className="notifications-list">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="notification-item"
                data-testid={`notification-${item.id}`}
                data-type={item.type}
                data-room={item.room?.code}
                data-author={item.authorId}
                title={
                  item.room
                    ? t("notifications.openRoom")
                    : t("notifications.title")
                }
                onClick={() => {
                  useNotifications.getState().markRead(item.id);
                  onOpen?.(item);
                  onClose();
                }}
              >
                <span className={`notification-icon is-${item.type}`}>
                  {item.type === "attention" ? (
                    <PiVibrate size={16} />
                  ) : (
                    <Icon name="chat" size={16} />
                  )}
                </span>
                <span className="notification-copy">
                  <span className="notification-line">
                    <strong>
                      {item.authorName ??
                        item.title ??
                        t("notifications.someoneCalledAttention")}
                    </strong>
                    <small>
                      {t(`notifications.kinds.${kindKey[item.type]}`)}
                    </small>
                  </span>
                  <span className="notification-text">{item.body}</span>
                  <span className="notification-meta">
                    {item.room?.name ? `${item.room.name} · ` : ""}
                    {time(item.createdAt)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>,
    document.body,
  );
}
