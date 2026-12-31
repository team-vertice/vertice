import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { StatusIcons } from "@/components/Icons/status";
import { UserAvatar } from "@/components/UserAvatar";
import { SELF, useSpeaking } from "@/hooks/useSpeaking";
import { openTextRoom, peekChat } from "@/lib/chat/client";
import { requestNotificationPermission } from "@/lib/notifications/notify";
import { joinRoom, moveMember } from "@/lib/runtime";
import { useApps } from "@/stores/apps";
import type { ListParticipant, RoomSummary } from "@/types/signaling";
import type {
  KeyboardEvent as KeyboardEventDoReact,
  PointerEvent as PointerEventDoReact,
} from "react";
import { IoSettingsOutline } from "react-icons/io5";
import { VpnBadge } from "@/features/vpn/VpnBadge";

export interface RoomDrag {
  start: (event: PointerEventDoReact<HTMLButtonElement>, code: string) => void;
  onKey: (event: KeyboardEventDoReact<HTMLButtonElement>, code: string) => void;
}

interface Props {
  item: RoomSummary;
  /**
 * role within the group: defines the color of the glyph.
 */
  index: number;
  active: boolean;
  reading: boolean;
  dragging: boolean;
  collapsed: boolean;
  selfId: string | null;
  /**
 * Only the Owner/Administrator drags it: for others, the handle doesn't even appear.
 */
  canDrag: boolean;
  canMoveMembers?: boolean;
  drag: RoomDrag;
  onManage: (code: string) => void;
  onToggleParticipants: (code: string) => void;
  /** Leaving the welcome screen when a room/channel is chosen. */
  onOpenRoom?: () => void;
}

/**
 * The state in words: serves the screen reader and tests.
 */
const participantState = (person: ListParticipant): string =>
  [
    person.deafened ? "deafened" : person.muted ? "muted" : "",
    person.screenSharing ? "sharing" : "",
    person.camera ? "camera" : "",
  ]
    .filter(Boolean)
    .join(" ");

function RoomMember({
  code,
  person: person,
  selfId,
  index,
  speaking,
  canMove,
}: {
  code: string;
  person: ListParticipant;
  selfId: boolean;
  index: number;
  speaking: ReadonlySet<string>;
  canMove: boolean;
}) {
  const { t } = useTranslation();
  const sessions = useApps((state) => state.sessions);
  const inApp = sessions.some((session) =>
    session.participants.some((participant) => participant.id === person.id),
  );
  const talking = speaking.has(selfId ? SELF : person.id);
  // Only voice rooms have participants; text room is a channel and does not go here.
  const state = [participantState(person), inApp ? "in-app" : ""]
    .filter(Boolean)
    .join(" ");
  // `data-state` is internal contract (the CSS reads "transmitting"); the title is
  // interface text and follows the language.
  const spokenState = [
    person.deafened
      ? t("rooms.room.deafened")
      : person.muted
        ? t("rooms.room.muted")
        : "",
    person.screenSharing ? t("rooms.room.sharing") : "",
    person.camera ? t("rooms.room.camera") : "",
  ]
    .filter(Boolean)
    .join(" ");
  // Pointer-based drag: works with mouse and touch (Android), unlike HTML5 DnD.
  // Moving yourself is always allowed; moving someone else depends on `canMove`.
  const draggable = canMove || selfId;
  const cleanup = useRef<(() => void) | null>(null);
  return (
    <li
      className="room-member"
      data-testid={`participant-${code}-${person.id}`}
      data-state={state}
      data-moderation=""
      data-target-id={person.id}
      data-target-account-id={person.accountId ?? ""}
      data-target-name={person.displayName ?? person.userName}
      data-target-tag={person.userName}
      data-target-online="1"
      data-target-bot={person.bot ? "1" : undefined}
      data-target-self={selfId ? "1" : undefined}
      data-target-server-muted={person.serverMuted ? "1" : "0"}
      data-target-server-deafened={person.serverDeafened ? "1" : "0"}
      data-profile-user-name={person.userName}
      data-profile-name={person.displayName ?? person.userName}
      data-profile-account-id={person.accountId ?? ""}
      data-profile-avatar={person.avatar ?? ""}
      data-profile-avatar-mime={person.avatarMime ?? ""}
      data-profile-owner={person.role?.owner ? "1" : "0"}
      data-profile-bot={person.bot ? "1" : undefined}
      data-profile-role={JSON.stringify(person.role ?? null)}
      data-profile-roles={JSON.stringify(person.roles ?? [])}
      data-movable={draggable ? "1" : undefined}
      title={draggable ? t("rooms.room.dragMember") : undefined}
      onPointerDown={(event) => {
        if (!draggable || event.button !== 0) return;
        const startX = event.clientX;
        const startY = event.clientY;
        let activeDrag = false;
        let target: HTMLElement | null = null;
        let ghost: HTMLElement | null = null;

        const clearDrag = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onRelease);
          window.removeEventListener("pointercancel", onRelease);
          target?.classList.remove("is-drop-member");
          ghost?.remove();
          document.body.classList.remove("move-member-active");
          cleanup.current = null;
        };
        const onMove = (movement: PointerEvent) => {
          if (!activeDrag) {
            if (Math.hypot(movement.clientX - startX, movement.clientY - startY) < 8)
              return;
            activeDrag = true;
            document.body.classList.add("move-member-active");
            ghost = document.createElement("div");
            ghost.className = "drag-ghost";
            ghost.textContent = person.displayName ?? person.userName;
            document.body.append(ghost);
          }
          movement.preventDefault();
          if (ghost) {
            ghost.style.left = `${movement.clientX + 12}px`;
            ghost.style.top = `${movement.clientY + 12}px`;
          }
          const found = document
            .elementFromPoint(movement.clientX, movement.clientY)
            ?.closest<HTMLElement>("[data-code]");
          const destination =
            found && found.dataset.type !== "text" ? found : null;
          if (target !== destination) target?.classList.remove("is-drop-member");
          target = destination;
          if (target) target.classList.add("is-drop-member");
        };
        const onRelease = () => {
          const destination = target?.getAttribute("data-code") ?? null;
          const moved = activeDrag;
          clearDrag();
          if (!moved) return;
          // The browser may synthesize a click after the drag: the profile card ignores
          // clicks for a moment so the drop does not open it.
          document.documentElement.dataset.ignoreProfile = String(Date.now());
          if (destination && destination !== code) moveMember(person.id, destination);
        };
        cleanup.current?.();
        cleanup.current = clearDrag;
        window.addEventListener("pointermove", onMove, { passive: false });
        window.addEventListener("pointerup", onRelease, { once: true });
        window.addEventListener("pointercancel", onRelease, { once: true });
      }}
    >
      <UserAvatar
        name={person.displayName ?? person.userName}
        avatar={person.avatar}
        avatarMime={person.avatarMime}
        speaking={talking}
        colorIndex={index}
      />
      <span className="room-member-name">
        {person.displayName ?? person.userName}
        {selfId && <small> {t("rooms.room.you")}</small>}
      </span>
      {person.vpn && <VpnBadge ip={person.vpnIp} />}
      <span
        className="room-member-state"
        title={spokenState || t("rooms.room.speaking")}
      >
        <StatusIcons
          participantId={person.id}
          muted={person.muted}
          deafened={person.deafened}
          sharing={person.screenSharing}
          camera={person.camera}
        />
      </span>
    </li>
  );
}

/**
 * A room in the list: drag handle, glyph, name, count (voice numbers), and the
 * actions that appear above the line when hovering the mouse. The highlight is the line
 * entire — including the handle and actions — and not just the name button.
 */
export function RoomRow({
  item,
  index,
  active,
  reading,
  dragging,
  collapsed,
  selfId,
  canDrag,
  canMoveMembers = false,
  drag,
  onManage,
  onToggleParticipants,
  onOpenRoom,
}: Props) {
  const { t } = useTranslation();
  const speaking = useSpeaking();
  const isText = item.kind === "text";
  return (
    <div
      className={`room-item${dragging ? " is-dragging" : ""}`}
      data-code={item.code}
      data-type={item.kind ?? "voice"}
      onDragOver={(event) => {
        if (!canMoveMembers || item.kind === "text") return;
        if (
          !event.dataTransfer.types.includes(
            "application/x-vertice-participante",
          )
        )
          return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        event.currentTarget.classList.add("is-drop-member");
      }}
      onDragLeave={(event) => {
        event.currentTarget.classList.remove("is-drop-member");
      }}
      onDrop={(event) => {
        if (!canMoveMembers || item.kind === "text") return;
        const peerId = event.dataTransfer.getData(
          "application/x-vertice-participante",
        );
        event.currentTarget.classList.remove("is-drop-member");
        if (!peerId) return;
        event.preventDefault();
        event.stopPropagation();
        moveMember(peerId, item.code);
      }}
    >
      <div className={`room-row${active ? " active" : ""}${reading ? " is-reading" : ""}`}>
        {canDrag && (
          <button
            type="button"
            className="room-grip"
            title={t("rooms.room.dragTitle")}
            aria-label={t("rooms.room.reorder", { nome: item.roomName })}
            data-testid={`handle-${item.code}`}
            onPointerDown={(event) => drag.start(event, item.code)}
            onKeyDown={(event) => drag.onKey(event, item.code)}
          >
            ⠿
          </button>
        )}

        <button
          type="button"
          className="room-button"
          title={item.description}
          data-testid={`room-${item.code}`}
          onClick={() => {
            // Click is the gesture that the browser accepts to ask for warning permission.
            void requestNotificationPermission();
            onOpenRoom?.();
            // Text room is a channel: opens in the center and maintains the call.
            if (isText) openTextRoom(item.code);
            else joinRoom(item.code);
          }}
        >
          <span
            className={`room-glyph${isText ? " is-text" : ""}`}
            data-color={index % 3}
            aria-hidden="true"
          >
            {isText ? "#" : item.icon}
          </span>
          <span className="room-name">
            {item.roomName}
            {item.protected && (
              <i
                className="room-lock"
                title={t("rooms.room.passwordTitle")}
                aria-label={t("rooms.room.passwordAria")}
                data-testid={`lock-${item.code}`}
              >
                🔒
              </i>
            )}
          </span>
          {!isText && item.vpn?.enabled && (
            <span
              className="room-vpn"
              data-testid={`vpn-${item.code}`}
              title={t("rooms.room.vpnTitle", {
                connected: item.vpn.connected ?? 0,
                capacity: item.vpn.capacity,
              })}
            >
              VPN {item.vpn.connected ?? 0}/{item.vpn.capacity}
            </span>
          )}
          {!isText && (
            <span className={`room-count${item.count > 0 ? " is-full" : ""}`}>
              {item.count}
            </span>
          )}
        </button>

        <div className="room-actions">
          {/*
 * Permissions: only for those who manage it (Owner, Administrator,
 *               `gerenciar_salas` or creator).
 */}
          {item.manage && (
            <button
              type="button"
              className="room-chat"
              title={t("rooms.room.permissions", { nome: item.roomName })}
              aria-label={t("rooms.room.permissions", { nome: item.roomName })}
              data-testid={`room-permissions-${item.code}`}
              onClick={() => onManage(item.code)}
            >
              <IoSettingsOutline data-theme-icon="gear" />
            </button>
          )}

          {/*
 * Read the chat without logging in: only in voice rooms without a password.
 */}
          {!item.protected && !isText && (
            <button
              type="button"
              className={`room-chat${reading ? " is-reading" : ""}`}
              title={
                reading
                  ? t("rooms.room.chatOpenTitle", { nome: item.roomName })
                  : t("rooms.room.readChatTitle", { nome: item.roomName })
              }
              aria-label={t("rooms.room.readChatTitle", { nome: item.roomName })}
              data-testid={`room-chat-${item.code}`}
              onClick={() => peekChat(item.code)}
            >
              <Icon name="chat" size={15} />
            </button>
          )}

          {!!item.participants?.length && (
            <button
              type="button"
              className="room-members-toggle"
              aria-expanded={!collapsed}
              aria-label={
                collapsed
                  ? t("rooms.room.showParticipants", { nome: item.roomName })
                  : t("rooms.room.hideParticipants", { nome: item.roomName })
              }
              title={
                collapsed
                  ? t("rooms.room.showParticipantsTitle")
                  : t("rooms.room.hideParticipantsTitle")
              }
              data-testid={`collapse-participants-${item.code}`}
              onClick={() => onToggleParticipants(item.code)}
            >
              {collapsed ? "▸" : "▾"}
            </button>
          )}
        </div>
      </div>

      {!!item.participants?.length && !collapsed && (
        <ul className="room-members" data-testid={`participants-${item.code}`}>
          {item.participants.map((person, index) => (
            <RoomMember
              key={person.id}
              code={item.code}
              person={person}
              index={index}
              speaking={speaking}
              selfId={person.id === selfId}
              canMove={canMoveMembers}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

