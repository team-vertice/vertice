import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BrandMark } from "@/components/BrandMark";
import { Icon } from "@/components/Icon";
import { PingMeter } from "@/features/call/PingMeter";
import { roomInviteLink } from "@/features/deeplink/handoff";
import { VpnRoomButton } from "@/features/vpn/VpnRoomButton";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { NewspaperIcon } from "@/features/whats-new/NewspaperIcon";
import { openWhatsNew } from "@/features/whats-new/open";
import { closeChat } from "@/lib/chat/client";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { useLocalVpn } from "@/stores/localVpn";
import type { AppNotification } from "@/stores/notifications";

interface Props {
  onNotify: (mensagem: string) => void;
  /** Mobile drawer with rooms and participants. */
  menuOpen?: boolean;
  onToggleMenu?: () => void;
  /** Mobile action on the right: people outside the call, chat inside it. */
  peopleOpen?: boolean;
  onTogglePeople?: () => void;
  peopleOnline?: number;
  onOpenNotification?: (item: AppNotification) => void;
  /** Welcome screen: the people action wins even while a call stays active. */
  home?: boolean;
}

export function TopBar({
  onNotify,
  menuOpen = false,
  onToggleMenu,
  peopleOpen = false,
  onTogglePeople,
  peopleOnline = 0,
  onOpenNotification,
  home = false,
}: Props) {
  const { t } = useTranslation();
  const room = useCall((state) => state.room);
  const textRoom = useCall((state) => state.textRoom);
  const rooms = useCall((state) => state.rooms);
  const readingOutside = useChat((state) => state.outside);
  const readCode = useChat((state) => state.room);
  const chatOpen = useChat((state) => state.open);
  const chatDetached = useChat((state) => state.detached);
  const unread = useChat((state) => state.unread);
  const localVpnMode = useLocalVpn((state) => state.mode);
  const localVpnPhase = useLocalVpn((state) => state.phase);
  const localVpnRoom = useLocalVpn((state) => state.roomName);
  const localVpnPassword = useLocalVpn((state) => state.password);
  const [shellVpnRoom, setShellVpnRoom] = useState<string | null>(null);

  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop?.servidor) {
      setShellVpnRoom(null);
      return;
    }
    let alive = true;
    void desktop
      .servidor()
      .then((info) => {
        if (!alive) return;
        const match = /^vpn:([0-9a-f]{16}(?:-\d{1,5})?\.nuuvia\.vpn)$/i.exec(
          String(info?.configurado ?? ""),
        );
        setShellVpnRoom(match ? match[1]!.toLowerCase() : null);
      })
      .catch(() => {
        if (alive) setShellVpnRoom(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  const localVpnActive =
    localVpnMode !== "off" &&
    localVpnPhase === "connected" &&
    Boolean(localVpnRoom);
  const inviteVpnRoom = localVpnActive ? localVpnRoom : shellVpnRoom;
  const inviteVpnPassword = localVpnActive ? localVpnPassword : "";
  // Same rule as the floating ball: people outside the call (or in the text
  // room), chat while inside a voice room.
  const showPeople = home || !room || textRoom !== null;
  // Voice room whose chat is open in the drawer, without entering it.
  const peeked =
    !textRoom && readingOutside
      ? (rooms.find(
          (item) => item.code === readCode && item.kind !== "text",
        ) ?? null)
      : null;
  const isText = Boolean(textRoom);
  const desktopShell = Boolean(getDesktopBridge()?.shell);
  // The header talks about the room on the screen — not the call, which can be
  // another (then it appears as "in the voice in …").
  const shown = textRoom ?? peeked ?? room;
  const invite = !isText && !peeked;

  const copy = async (text: string, confirmation: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(confirmation);
    } catch {
      onNotify(t("call.top.copyFailed"));
    }
  };

  const toggleConversation = () => {
    const chat = useChat.getState();
    if (chatDetached) chat.collapse();
    else if (chatOpen) closeChat();
    else chat.toggleChat();
  };

  return (
    <header className="topbar">
      <div className="room-heading">
        <button
          type="button"
          className={`mobile-brand${menuOpen ? " is-open" : ""}`}
          aria-label={t(menuOpen ? "app.closeMenu" : "app.openMenu")}
          aria-expanded={menuOpen}
          aria-controls="menu-lateral"
          title={t(menuOpen ? "app.closeMenu" : "app.openMenu")}
          data-testid="open-menu"
          onClick={onToggleMenu}
        >
          <BrandMark />
        </button>
        <div className="room-symbol" aria-hidden="true">
          {isText ? "✎" : (peeked?.icon ?? "⌁")}
        </div>
        <div className="room-heading-copy">
          <div className="room-heading-top">
            <h1 data-testid="room-title">
              {shown?.roomName ?? t("call.top.noRoom")}
            </h1>
            {!isText && !peeked && <VpnRoomButton />}
          </div>
          <p>
            {isText
              ? room
                ? t("call.top.textRoomInVoice", { sala: room.roomName })
                : t("call.top.textRoom")
              : peeked
                ? room
                  ? t("call.top.voiceRoomInVoice", { sala: room.roomName })
                  : t("call.top.voiceRoomReading")
                : room
                  ? t("call.top.voiceRoomActive")
                  : t("call.top.chooseRoom")}
          </p>
        </div>
      </div>
      <div className="topbar-actions">
        <div className="topbar-actions-desktop">
          {invite && (
            <>
              <button
                className="code-button"
                title={t("call.top.copyCode")}
                disabled={!room}
                data-testid="room-code"
                onClick={() =>
                  room && void copy(room.code, t("call.top.codeCopied"))
                }
              >
                {t("call.top.code")} <strong>{room?.code ?? "---"}</strong>
              </button>
              <button
                className="icon-button"
                title={t("call.top.copyInvite")}
                aria-label={t("call.top.copyInvite")}
                disabled={!room}
                onClick={() =>
                  room &&
                  void copy(
                    roomInviteLink(location, room.code, {
                      vpnRoom: inviteVpnRoom,
                      vpnPassword: inviteVpnPassword,
                    }),
                    t("call.top.inviteCopied"),
                  )
                }
              >
                ↗
              </button>
            </>
          )}
          <PingMeter />
        </div>

        {showPeople ? (
          <button
            type="button"
            className="mobile-action"
            aria-label={t("chat.people.serverTitle")}
            aria-pressed={peopleOpen}
            title={t("chat.people.serverTitle")}
            data-testid="mobile-people-action"
            onClick={onTogglePeople}
          >
            <Icon name="people" size={22} />
            {peopleOnline > 0 && (
              <span className="chat-badge">
                {peopleOnline > 99 ? "99+" : peopleOnline}
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            className="mobile-action"
            aria-label={chatOpen ? t("chat.fab.close") : t("chat.fab.open")}
            aria-pressed={chatOpen}
            title={t("chat.fab.hint")}
            data-testid="mobile-chat-action"
            onClick={toggleConversation}
          >
            <Icon name="chat" size={22} />
            {unread > 0 && (
              <span className="chat-badge">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </button>
        )}

        {!desktopShell && (
          <button
            type="button"
            className="whats-new-button"
            aria-label={t("whatsNew.open")}
            title={t("whatsNew.open")}
            data-testid="whats-new-open"
            onClick={openWhatsNew}
          >
            <NewspaperIcon />
          </button>
        )}
        <NotificationBell onOpen={onOpenNotification} />
      </div>
    </header>
  );
}
