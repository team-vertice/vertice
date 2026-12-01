import "./Sidebar.css";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as KeyboardEventDoReact,
  type PointerEvent as PointerEventDoReact,
} from "react";
import { useTranslation } from "react-i18next";
import { STORAGE } from "@/config";
import { RoleBadge } from "@/features/roles/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { joinRoom } from "@/lib/runtime";
import type { RoomSummary } from "@/types/signaling";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import {
  NO_GROUP,
  groupRooms,
  createGroup,
  fitNewRooms,
  defaultLayout,
  readLayout,
  moveFromGroup,
  moveGroup,
  moveGroupInList,
  moveInList,
  moveRoom,
  removeGroup,
  renameGroup,
  type RoomLayout,
} from "@/lib/rooms/layout";
import { saveGroups } from "@/lib/rooms/groups";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useGroups } from "@/stores/groups";
import { RoomRow, type RoomDrag } from "./RoomRow";
import { StatusPicker } from "./StatusPicker";
import { version } from "../../../../package.json";
import {
  IoColorPaletteOutline,
  IoSettingsOutline,
  IoShieldCheckmarkOutline,
  IoStorefrontOutline,
} from "react-icons/io5";

interface Props {
  onOpenAccount: () => void;
  /** Open the theme store (Lojinha on a server, Seus temas in local mode). */
  onOpenThemes?: () => void;
  /** Desktop local mode: open the VPN tab (local Nuuvia room). */
  onOpenVpn?: () => void;
  onCreateRoom: () => void;
  onManageRoom: (roomCode: string) => void;
  /**
   * Group permissions — those that its rooms can inherit.
   */
  onManageGroup: (group: { id: string; name: string }) => void;
  /** Brand click: opens the welcome screen, without leaving the voice call. */
  onHome?: () => void;
  /** Any room/channel choice leaves the welcome screen. */
  onOpenRoom?: () => void;
  /** Mobile drawer: open state and close action. */
  mobileOpen?: boolean;
  onCloseMenu?: () => void;
}

/**
 * Collected groups: this is the preference of the viewer, not the server.
 */
function readCollapsedGroups(): Record<string, boolean> {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE.collapsedGroups) ?? "{}",
    ) as Record<string, unknown> | null;
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    const collapsedGroups: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(stored))
      if (value === true) collapsedGroups[key] = true;
    return collapsedGroups;
  } catch {
    return {};
  }
}

/**
 * Rooms whose list of participants was collected; saved to survive reloading.
 */
function readCollapsedRooms(): string[] {
  try {
    const storedRooms = JSON.parse(
      localStorage.getItem(STORAGE.collapsedParticipants) ?? "[]",
    );
    return Array.isArray(storedRooms)
      ? storedRooms.filter((c): c is string => typeof c === "string")
      : [];
  } catch {
    return [];
  }
}

export function Sidebar({
  onOpenAccount,
  onOpenThemes,
  onOpenVpn,
  onCreateRoom,
  onManageRoom,
  onManageGroup,
  onHome,
  onOpenRoom,
  mobileOpen = false,
  onCloseMenu,
}: Props) {
  const { t } = useTranslation();
  const appVersion = getDesktopBridge()?.appVersion ?? version;
  const {
    rooms,
    room,
    textRoom: textRoom,
    name,
    myId: myId,
    profile: profile,
    mode: mode,
    account,
  } = useCall();
  const outsideReading = useChat((state) => state.outside);
  const readCode = useChat((state) => state.room);
  const {
    layout: serverLayout,
    canEdit: canEditOnServer,
    received,
  } = useGroups();
  const [roomCode, setRoomCode] = useState("");
  const [collapsedRooms, setCollapsedRooms] = useState<string[]>(readCollapsedRooms);
  const [collapsedGroups, setCollapsedGroups] =
    useState<Record<string, boolean>>(readCollapsedGroups);
  // While the server did not respond, the local cache (and the right that the
  // profile already counts); Afterwards, the server is in charge.
  const [layout, setLayout] = useState<RoomLayout | null>(
    () => serverLayout ?? readLayout(),
  );
  const [dragging, setDragging] = useState<string | null>(null);
  // Group being dragged (entire header moves, not rooms).
  const [movingGroup, setMovingGroup] = useState<string | null>(null);
  const groupDrag = useRef<{
    id: string;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const drag = useRef<{
    roomCode: string;
    startY: number;
    moved: boolean;
  } | null>(null);
  // Dragging changes the layout several times; the server only receives it at the end.
  const activeLayout = useRef<RoomLayout | null>(null);

  // Before the server's response: in local mode, the account created in the app applies
  // (guest does not organize); in server mode, Owner/Administrator.
  const canEdit = received
    ? canEditOnServer
    : mode === "local"
      ? account
      : Boolean(profile?.owner || profile?.permissions?.includes("administrador"));
  const canMoveMembers = Boolean(
    profile?.owner ||
      profile?.permissions?.includes("administrador") ||
      profile?.permissions?.includes("mover_membros"),
  );

  // New server layout (login, someone else editing) replaces location.
  useEffect(() => {
    if (serverLayout) setLayout(serverLayout);
  }, [serverLayout]);

  // First opening with rooms: two groups (voice and text) as a starting point.
  useEffect(() => {
    if (layout || !rooms.length) return;
    setLayout(defaultLayout(rooms));
  }, [layout, rooms]);

  // The server without groups (first time, or the guest who became an account now
  // can organize): whoever organizes sends what is already on the screen. Without this the
  // server is left without any layout — and the group, which holds the permissions
  // inheritable, would not exist there.
  useEffect(() => {
    if (!received || serverLayout || !layout || !canEdit) return;
    saveGroups(layout);
  }, [received, serverLayout, layout, canEdit]);

  useEffect(() => {
    activeLayout.current = layout;
  }, [layout]);

  // Room that appeared later — created or released by permission — is left without a group.
  // Only those who edit record this: for others, the screen already shows "No group".
  useEffect(() => {
    if (!layout || !canEdit) return;
    const encaixado = fitNewRooms(layout, rooms);
    if (encaixado === layout) return;
    setLayout(encaixado);
    saveGroups(encaixado);
  }, [layout, rooms, canEdit]);

  const mounted = groupRooms(layout ?? { groups: [], loose: [] }, rooms);

  /**
   * Change made by the editor: it is valid on the screen and goes to the server.
   */
  const change = (changeFn: (current: RoomLayout) => RoomLayout) => {
    if (!canEdit) return;
    const next = layout ? changeFn(layout) : layout;
    if (!next || next === layout) return;
    setLayout(next);
    saveGroups(next);
  };

  const toggleGroup = (id: string) =>
    setCollapsedGroups((current) => {
      const next = { ...current, [id]: !current[id] };
      try {
        localStorage.setItem(STORAGE.collapsedGroups, JSON.stringify(next));
      } catch {
        /*
         * private mode: valid only in this session
         */
      }
      return next;
    });

  const toggleCollapsed = (room: string) => {
    const proximas = collapsedRooms.includes(room)
      ? collapsedRooms.filter((c) => c !== room)
      : [...collapsedRooms, room];
    setCollapsedRooms(proximas);
    try {
      localStorage.setItem(
        STORAGE.collapsedParticipants,
        JSON.stringify(proximas),
      );
    } catch {
      /*
       * private mode: valid only in this session
       */
    }
  };

  const joinByCode = (event: FormEvent) => {
    event.preventDefault();
    const clean = roomCode.trim().toUpperCase();
    if (!clean) return;
    onOpenRoom?.();
    joinRoom(clean);
    setRoomCode("");
  };

  const startDrag = (
    event: PointerEventDoReact<HTMLButtonElement>,
    roomCode: string,
  ) => {
    if (event.button !== 0 || !canEdit) return;
    // No focus or text selection mid-drag.
    event.preventDefault();
    drag.current = { roomCode, startY: event.clientY, moved: false };
    setDragging(roomCode);

    // The pointer is tracked in the window, not in the handle: when changing from group to
    // line is reassembled (another parent), and the old handle leaves the document in the middle
    // of the drag. With listeners at the window, the gesture continues until released.
    window.addEventListener("pointermove", onDragMove);
    window.addEventListener("pointerup", onDragEnd);
    window.addEventListener("pointercancel", onDragEnd);
  };

  /**
   * The room or group under the pointer gives up its place: on top of another room it enters
   * before her; on the label or empty group notice, enters at the end. So a
   * empty group also accepts the drag (and shows where).
   */
  const onDragMove = (event: PointerEvent) => {
    const current = drag.current;
    if (!current) return;
    if (!current.moved && Math.abs(event.clientY - current.startY) < 4) return;
    current.moved = true;
    const targets = document.querySelectorAll<HTMLElement>(
      ".room-item, .room-group-title, .room-group-empty",
    );
    for (const target of targets) {
      const box = target.getBoundingClientRect();
      if (event.clientY < box.top || event.clientY > box.bottom) continue;
      const destination =
        target.closest<HTMLElement>(".room-group")?.dataset.group;
      if (!destination) return;
      const before = target.dataset.code;
      if (before === current.roomCode) return;
      setLayout((currentLayout) =>
        currentLayout
          ? moveRoom(currentLayout, current.roomCode, destination, before)
          : currentLayout,
      );
      return;
    }
  };

  /**
   * Letting go is the moment to send: during dragging the layout only changes on the screen.
   */
  const onDragEnd = () => {
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragEnd);
    window.removeEventListener("pointercancel", onDragEnd);
    const moved = drag.current?.moved;
    drag.current = null;
    setDragging(null);
    if (moved && activeLayout.current) saveGroups(activeLayout.current);
  };

  /**
   * Keyboard: ↑/↓ reorders in group; Ctrl+↑/↓ changes group.
   */
  const onDragKey = (
    event: KeyboardEventDoReact<HTMLButtonElement>,
    roomCode: string,
  ) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const step: -1 | 1 = event.key === "ArrowUp" ? -1 : 1;
    const withGroup = event.ctrlKey || event.metaKey;
    change((current) =>
      withGroup
        ? moveFromGroup(current, roomCode, step)
        : moveInList(current, roomCode, step),
    );
  };

  const roomDrag: RoomDrag = {
    start: startDrag,
    onKey: onDragKey,
  };

  /**
   * Move entire group: The header handle drags the category (rooms
   * go together). Enter before the group with the middle below the pointer;
   * passing them all, it goes to the end.
   */
  const startGroupDrag = (
    event: PointerEventDoReact<HTMLButtonElement>,
    id: string,
  ) => {
    if (event.button !== 0 || !canEdit) return;
    event.preventDefault();
    groupDrag.current = { id, startY: event.clientY, moved: false };
    setMovingGroup(id);
    window.addEventListener("pointermove", onGroupMove);
    window.addEventListener("pointerup", onGroupEnd);
    window.addEventListener("pointercancel", onGroupEnd);
  };

  const onGroupMove = (event: PointerEvent) => {
    const current = groupDrag.current;
    if (!current) return;
    if (!current.moved && Math.abs(event.clientY - current.startY) < 4) return;
    current.moved = true;

    let before: string | null = null;
    const groups = document.querySelectorAll<HTMLElement>(
      ".room-group[data-group]",
    );
    for (const target of groups) {
      const id = target.dataset.group;
      // "No group" is the end of the list: it is not a reference.
      if (!id || id === NO_GROUP || id === current.id) continue;
      const box = target.getBoundingClientRect();
      if (event.clientY < box.top + box.height / 2) {
        before = id;
        break;
      }
    }
    setLayout((currentLayout) =>
      currentLayout ? moveGroup(currentLayout, current.id, before) : currentLayout,
    );
  };

  const onGroupEnd = () => {
    window.removeEventListener("pointermove", onGroupMove);
    window.removeEventListener("pointerup", onGroupEnd);
    window.removeEventListener("pointercancel", onGroupEnd);
    const moved = groupDrag.current?.moved;
    groupDrag.current = null;
    setMovingGroup(null);
    if (moved && activeLayout.current) saveGroups(activeLayout.current);
  };

  /**
   * ↑/↓ on the group handle: move up or down one role, without dragging.
   */
  const onGroupKey = (
    event: KeyboardEventDoReact<HTMLButtonElement>,
    id: string,
  ) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const step: -1 | 1 = event.key === "ArrowUp" ? -1 : 1;
    change((current) => moveGroupInList(current, id, step));
  };

  const newGroup = () => {
    if (!layout || !canEdit) return;
    const next = createGroup(layout);
    const created = next.groups[next.groups.length - 1];
    setLayout(next);
    saveGroups(next);
    if (!created) return;
    setEditing(created.id);
    setEditingName(created.groupName);
  };

  const saveGroupName = (id: string) => {
    const name = editingName.trim();
    if (name) change((current) => renameGroup(current, id, name));
    setEditing(null);
  };

  const renderRow = (item: RoomSummary, index: number) => {
    const reading = outsideReading && readCode === item.code;
    // Highlight: the call room, the open channel in the center or the one that is
    // being read on the side — even empty.
    const active =
      room?.code === item.code || textRoom?.code === item.code || reading;
    return (
      <RoomRow
        key={item.code}
        item={item}
        index={index}
        active={active}
        reading={reading}
        dragging={dragging === item.code}
        collapsed={collapsedRooms.includes(item.code)}
        selfId={myId}
        canDrag={canEdit}
        canMoveMembers={canMoveMembers}
        drag={roomDrag}
        onManage={onManageRoom}
        onToggleParticipants={toggleCollapsed}
        onOpenRoom={onOpenRoom}
      />
    );
  };

  /**
   * Group without rooms: a visible target for anyone who is going to drag one here.
   */
  const emptyGroup = (groupId: string) => (
    <p className="room-group-empty" data-testid={`empty-group-${groupId}`}>
      {canEdit ? t("rooms.group.emptyCanDrag") : t("rooms.group.empty")}
    </p>
  );

  const groupTitle = (
    groupId: string,
    groupName: string,
    collapsed: boolean,
  ) => (
    <h3 className="room-group-title">
      {/*
       * Group handle: drags the entire category, with the rooms inside.
       */}
      {canEdit && groupId !== NO_GROUP && editing !== groupId && (
        <button
          type="button"
          className="room-grip room-grip--group"
          title={t("rooms.group.dragTitle")}
          aria-label={t("rooms.group.move", { nome: groupName })}
          data-testid={`move-group-${groupId}`}
          onPointerDown={(event) => startGroupDrag(event, groupId)}
          onKeyDown={(event) => onGroupKey(event, groupId)}
        >
          ⠿
        </button>
      )}
      {editing === groupId ? (
        <input
          className="room-group-input"
          value={editingName}
          maxLength={30}
          autoFocus
          aria-label={t("rooms.group.nameLabel")}
          data-testid={`group-name-${groupId}`}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setEditingName(event.target.value)}
          onBlur={() => saveGroupName(groupId)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              saveGroupName(groupId);
            } else if (event.key === "Escape") {
              setEditing(null);
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="room-group-toggle"
          aria-expanded={!collapsed}
          aria-label={
            collapsed
              ? t("rooms.group.open", { nome: groupName })
              : t("rooms.group.close", { nome: groupName })
          }
          data-testid={`group-${groupId}`}
          onClick={() => toggleGroup(groupId)}
        >
          <span className="room-group-caret" aria-hidden="true">
            {collapsed ? "▸" : "▾"}
          </span>
          <span className="room-group-name">{groupName}</span>
        </button>
      )}
      <span className="room-group-linha" aria-hidden="true" />
      {canEdit && editing !== groupId && groupId !== NO_GROUP && (
        <span className="room-group-acoes">
          <button
            type="button"
            className="room-group-acao"
            title={t("rooms.group.permissionsTitle", { nome: groupName })}
            aria-label={t("rooms.group.permissions", { nome: groupName })}
            data-testid={`group-permissions-${groupId}`}
            onClick={() => onManageGroup({ id: groupId, name: groupName })}
          >
            <IoSettingsOutline />
          </button>
          <button
            type="button"
            className="room-group-acao"
            title={t("rooms.group.rename", { nome: groupName })}
            aria-label={t("rooms.group.rename", { nome: groupName })}
            data-testid={`rename-group-${groupId}`}
            onClick={() => {
              setEditing(groupId);
              setEditingName(groupName);
            }}
          >
            ✎
          </button>
          <button
            type="button"
            className="room-group-acao"
            title={t("rooms.group.removeTitle", { nome: groupName })}
            aria-label={t("rooms.group.remove", { nome: groupName })}
            data-testid={`remove-group-${groupId}`}
            onClick={() => change((current) => removeGroup(current, groupId))}
          >
            ✕
          </button>
        </span>
      )}
    </h3>
  );

  return (
    <aside
      id="menu-lateral"
      className={`sidebar${mobileOpen ? " is-mobile-open" : ""}`}
      aria-label={t("rooms.sidebar.navigation")}
    >
      {onCloseMenu && (
        <button
          type="button"
          className="sidebar-close-mobile"
          aria-label={t("app.closeMenu")}
          title={t("app.closeMenu")}
          data-testid="close-menu"
          onClick={onCloseMenu}
        >
          ✕
        </button>
      )}
      <button
        type="button"
        className="brand-lockup"
        data-testid="go-home"
        onClick={onHome}
      >
        <span className="brand-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className="brand-copy">
          <span className="brand-title">
            <span className="brand-name">Vértice </span>
            <span className="brand-version">v{appVersion}</span>
          </span>
          <span className="brand-caption">{t("rooms.brand.caption")}</span>
        </span>
      </button>

      {onOpenThemes && (
        <button
          type="button"
          className="sidebar-store"
          data-testid="open-themes"
          onClick={onOpenThemes}
        >
          {mode === "server" ? (
            <IoStorefrontOutline aria-hidden="true" />
          ) : (
            <IoColorPaletteOutline aria-hidden="true" />
          )}
          <span>
            {mode === "server"
              ? t("rooms.sidebar.store")
              : t("rooms.sidebar.themes")}
          </span>
        </button>
      )}

      <div className="sidebar-section-heading">
        <span>{t("rooms.sidebar.yourRooms")}</span>
        <button
          className="icon-button small"
          title={t("rooms.sidebar.createRoom")}
          aria-label={t("rooms.sidebar.createRoom")}
          data-testid="create-room"
          onClick={onCreateRoom}
        >
          +
        </button>
      </div>

      <form className="join-room-form" onSubmit={joinByCode}>
        <input
          maxLength={8}
          autoComplete="off"
          placeholder={t("rooms.sidebar.codePlaceholder")}
          aria-label={t("rooms.sidebar.codeLabel")}
          value={roomCode}
          data-testid="code-input"
          onChange={(event) => setRoomCode(event.target.value)}
        />
        <button
          type="submit"
          title={t("rooms.sidebar.joinByCode")}
          aria-label={t("rooms.sidebar.joinByCode")}
        >
          ↗
        </button>
      </form>

      <nav
        className={`room-list${dragging ? " is-dragging" : ""}`}
        aria-label={t("rooms.sidebar.available")}
        data-testid="room-list"
      >
        {rooms.length === 0 && (
          <p className="room-empty">{t("rooms.sidebar.empty")}</p>
        )}

        {mounted.groups.map(({ group, items }) => {
          const closed = Boolean(collapsedGroups[group.id]);
          return (
            <div
              className={`room-group${movingGroup === group.id ? " is-moving" : ""}`}
              key={group.id}
              data-group={group.id}
            >
              {groupTitle(group.id, group.groupName, closed)}
              {!closed &&
                items.map((item, index) => renderRow(item, index))}
              {!closed && items.length === 0 && emptyGroup(group.id)}
            </div>
          );
        })}

        {mounted.loose.length > 0 && (
          <div className="room-group" data-group={NO_GROUP}>
            {groupTitle(
              NO_GROUP,
              t("rooms.sidebar.ungrouped"),
              Boolean(collapsedGroups[NO_GROUP]),
            )}
            {!collapsedGroups[NO_GROUP] &&
              mounted.loose.map((item, index) => renderRow(item, index))}
          </div>
        )}

        {canEdit && !!rooms.length && (
          <button
            type="button"
            className="room-group-new"
            title={t("rooms.sidebar.newGroupTitle")}
            data-testid="new-group"
            onClick={newGroup}
          >
            {t("rooms.sidebar.newGroup")}
          </button>
        )}
      </nav>

      <div className="sidebar-footer">
        <div className="profile-row">
          <UserAvatar
            name={name || t("rooms.sidebar.guest")}
            avatar={profile?.avatar}
            avatarMime={profile?.avatarMime}
            colorIndex={1}
          />
          <div className="profile-details">
            <div className="profile-name-row">
              <strong data-testid="my-name">
                {name || t("rooms.sidebar.guest")}
              </strong>
              <RoleBadge
                role={
                  profile?.owner
                    ? { name: t("auth.account.owner"), color: "#f0c674" }
                    : (profile?.roles?.[0] ?? null)
                }
                small
              />
            </div>
            <StatusPicker />
          </div>
          {onOpenVpn && mode === "local" && getDesktopBridge() && (
            <button
              className="icon-button"
              title={t("rooms.sidebar.vpn")}
              aria-label={t("rooms.sidebar.vpn")}
              data-testid="open-vpn"
              onClick={onOpenVpn}
            >
              <IoShieldCheckmarkOutline />
            </button>
          )}
          <button
            className="icon-button"
            title={t("rooms.sidebar.nameAndServer")}
            aria-label={t("rooms.sidebar.nameAndServer")}
            data-testid="open-account"
            onClick={onOpenAccount}
          >
            <IoSettingsOutline />
          </button>
        </div>
      </div>
    </aside>
  );
}
