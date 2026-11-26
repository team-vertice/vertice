// Sidebar groups, like in Discord: each group is a list of rooms —
// voice and text mixed, in whatever order the person wants. The layout is from the server
// (everyone sees the same, and only the Owner/Administrator edits); what is kept
// here it's just the local cache, so the list appears correctly on the first painting.
// Room that has not yet been placed is in "No group", from where it can be
// dragged anywhere.
import { STORAGE } from "@/config";
import { i18n } from "@/i18n";
import type { RoomGroup, RoomLayout } from "@/types/signaling";

export type { RoomGroup, RoomLayout };

/**
 * Implicit group of rooms that are not in any group.
 */
export const NO_GROUP = "sem-grupo";

const MAX_NAME = 30;

export function groupId(): string {
  return `g-${Math.random().toString(36).slice(2, 9)}`;
}

const validName = (
  raw: unknown,
  fallback = i18n.t("rooms.group.defaultName"),
): string =>
  (typeof raw === "string" ? raw.trim().slice(0, MAX_NAME) : "") || fallback;

const validCodes = (raw: unknown): string[] =>
  Array.isArray(raw)
    ? raw.filter((code): code is string => typeof code === "string")
    : [];

/**
 * Saved layout; `null` when there is still nothing (first opening), which is
 * when default groups enter. Trash in storage also becomes `null`.
 */
export function readLayout(): RoomLayout | null {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE.roomGroups) ?? "null",
    ) as Record<string, unknown> | null;
    if (!stored) return null;
    // The cache keeps the historical Portuguese keys; new code also accepts
    // a canonical layout written by a future version.
    const rawGroups = Array.isArray(stored.grupos)
      ? stored.grupos
      : Array.isArray(stored.groups)
        ? stored.groups
        : null;
    if (!rawGroups) return null;
    const seen = new Set<string>();
    const groups: RoomGroup[] = [];
    for (const raw of rawGroups) {
      const group = raw as Record<string, unknown>;
      const id =
        typeof group?.id === "string" && group.id && group.id !== NO_GROUP
          ? group.id
          : groupId();
      if (seen.has(id)) continue;
      seen.add(id);
      const permissions = group?.permissoes ?? group?.permissions;
      groups.push({
        id,
        groupName: validName(group?.nome ?? group?.groupName),
        rooms: validCodes(group?.salas ?? group?.rooms),
        // The exceptions of the group travel together (the server sends only to those who
        // organizes); Here it is cache, and the server is the one who actually validates it.
        ...(permissions && typeof permissions === "object"
          ? { permissions: permissions as RoomGroup["permissions"] }
          : {}),
      });
    }
    return {
      groups,
      loose: validCodes(stored.soltas ?? stored.loose),
    };
  } catch {
    return null;
  }
}

export function saveLayout(layout: RoomLayout): void {
  try {
    // Persist the historical Portuguese keys; the in-memory layout is canonical.
    localStorage.setItem(
      STORAGE.roomGroups,
      JSON.stringify({
        grupos: layout.groups.map((group) => ({
          id: group.id,
          nome: group.groupName,
          salas: group.rooms,
          ...(group.permissions ? { permissoes: group.permissions } : {}),
        })),
        soltas: layout.loose,
      }),
    );
  } catch {
    /*
 * private mode: valid only in this session
 */
  }
}

/**
 * Order that the previous version (separate voice/text) had saved, if any.
 */
function oldOrder(): { voz: string[]; texto: string[] } | null {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE.roomOrder) ?? "null",
    ) as { voz?: unknown; texto?: unknown } | null;
    if (!stored || typeof stored !== "object") return null;
    return { voz: validCodes(stored.voz), texto: validCodes(stored.texto) };
  } catch {
    return null;
  }
}

const bySavedOrder = <T extends { code: string }>(list: T[], saved?: string[]): T[] => {
  const position = new Map((saved ?? []).map((code, index) => [code, index]));
  const weight = (code: string) => position.get(code) ?? Number.MAX_SAFE_INTEGER;
  return [...list].sort((a, b) => weight(a.code) - weight(b.code));
};

/**
 * First opening: two categories, voice rooms and text channels.
 */
export function defaultLayout(rooms: { code: string; kind?: "voice" | "text" }[]): RoomLayout {
  const old = oldOrder();
  const voice = bySavedOrder(
    rooms.filter((item) => item.kind !== "text"),
    old?.voz,
  ).map((item) => item.code);
  const text = bySavedOrder(
    rooms.filter((item) => item.kind === "text"),
    old?.texto,
  ).map((item) => item.code);
  const groups: RoomGroup[] = [];
  if (voice.length)
    groups.push({
      id: groupId(),
      groupName: i18n.t("rooms.group.defaultVoice"),
      rooms: voice,
    });
  if (text.length)
    groups.push({
      id: groupId(),
      groupName: i18n.t("rooms.group.defaultText"),
      rooms: text,
    });
  return { groups: groups, loose: [] };
}

/**
 * Room that appeared later (created or released by permission) is left without a group.
 */
export function fitNewRooms(
  layout: RoomLayout,
  rooms: { code: string }[],
): RoomLayout {
  const known = new Set(layout.loose);
  for (const group of layout.groups) for (const code of group.rooms) known.add(code);
  const newRooms = rooms.map((item) => item.code).filter((code) => !known.has(code));
  if (!newRooms.length) return layout;
  return { ...layout, loose: [...layout.loose, ...newRooms] };
}

export interface MountedGroup<T> {
  group: RoomGroup;
  items: T[];
}

/**
 * Adds layout and server list: only the rooms that exist, in the saved order.
 */
export function groupRooms<T extends { code: string }>(
  layout: RoomLayout,
  rooms: T[],
): { groups: MountedGroup<T>[]; loose: T[] } {
  const byCode = new Map(rooms.map((item) => [item.code, item]));
  const placed = new Set<string>();
  const groups = layout.groups.map((group) => {
    const items = group.rooms
      .map((code) => byCode.get(code))
      .filter((item): item is T => Boolean(item));
    for (const item of items) placed.add(item.code);
    return { group, items };
  });
  const loose: T[] = [];
  for (const code of layout.loose) {
    const item = byCode.get(code);
    if (!item || placed.has(code)) continue;
    loose.push(item);
    placed.add(code);
  }
  // Safety net: what hasn't been `fitNewRooms` yet doesn't disappear.
  for (const item of rooms) if (!placed.has(item.code)) loose.push(item);
  return { groups, loose };
}

/**
 * Moves the room to a group (or to "No group"), in place of `before` when
 * there is — that's what the drag does when it passes over another room. Go through
 * group label puts at the end.
 */
export function moveRoom(
  layout: RoomLayout,
  code: string,
  destination: string,
  before?: string,
): RoomLayout {
  const currentGroup = layout.groups.find((group) => group.rooms.includes(code));
  const currentList = currentGroup
    ? currentGroup.rooms
    : layout.loose.includes(code)
      ? layout.loose
      : null;
  if (!currentList) return layout;
  // It's already exactly there: nothing changes (and the drag doesn't keep re-rendering).
  const following = currentList[currentList.indexOf(code) + 1];
  if ((currentGroup?.id ?? NO_GROUP) === destination && following === before) return layout;

  const groups = layout.groups.map((group) => ({
    ...group,
    rooms: group.rooms.filter((item) => item !== code),
  }));
  const loose = layout.loose.filter((item) => item !== code);
  if (destination === NO_GROUP) {
    const index = before ? loose.indexOf(before) : -1;
    if (index >= 0) loose.splice(index, 0, code);
    else loose.push(code);
    return { ...layout, groups: groups, loose: loose };
  }
  const target = groups.find((group) => group.id === destination);
  if (!target) return layout;
  const index = before ? target.rooms.indexOf(before) : -1;
  if (index >= 0) target.rooms.splice(index, 0, code);
  else target.rooms.push(code);
  return { ...layout, groups: groups, loose: loose };
}

/**
 * ↑/↓: moves up or down one role within the same group.
 */
export function moveInList(
  layout: RoomLayout,
  code: string,
  step: -1 | 1,
): RoomLayout {
  const group = layout.groups.find((item) => item.rooms.includes(code));
  if (group) {
    const de = group.rooms.indexOf(code);
    const to = de + step;
    if (to < 0 || to >= group.rooms.length) return layout;
    const rooms = [...group.rooms];
    rooms.splice(de, 1);
    rooms.splice(to, 0, code);
    return {
      ...layout,
      groups: layout.groups.map((item) =>
        item.id === group.id ? { ...item, rooms: rooms } : item,
      ),
    };
  }
  const from = layout.loose.indexOf(code);
  const to = from + step;
  if (from < 0 || to < 0 || to >= layout.loose.length) return layout;
  const loose = [...layout.loose];
  loose.splice(from, 1);
  loose.splice(to, 0, code);
  return { ...layout, loose: loose };
}

/**
 * Ctrl+↑/↓: change group, entering the end of the neighboring group.
 */
export function moveFromGroup(
  layout: RoomLayout,
  code: string,
  step: -1 | 1,
): RoomLayout {
  const destinations = [...layout.groups.map((group) => group.id), NO_GROUP];
  const current =
    layout.groups.find((group) => group.rooms.includes(code))?.id ??
    (layout.loose.includes(code) ? NO_GROUP : null);
  if (!current) return layout;
  const target = destinations[destinations.indexOf(current) + step];
  if (!target) return layout;
  return moveRoom(layout, code, target);
}

/**
 * Moves the entire group to before another (`before`) or to the end without it.
 * The rooms do not change groups: only the order in which the groups appear changes.
 */
export function moveGroup(
  layout: RoomLayout,
  id: string,
  before: string | null = null,
): RoomLayout {
  const group = layout.groups.find((item) => item.id === id);
  if (!group) return layout;
  const remaining = layout.groups.filter((item) => item.id !== id);
  if (!before) return { ...layout, groups: [...remaining, group] };
  const index = remaining.findIndex((item) => item.id === before);
  if (index < 0) return layout;
  const groups = [...remaining];
  groups.splice(index, 0, group);
  return { ...layout, groups: groups };
}

/**
 * ↑/↓ in the group header: move up or down one role.
 */
export function moveGroupInList(
  layout: RoomLayout,
  id: string,
  step: -1 | 1,
): RoomLayout {
  const from = layout.groups.findIndex((group) => group.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= layout.groups.length) return layout;
  const groups = [...layout.groups];
  const [moved] = groups.splice(from, 1);
  if (!moved) return layout;
  groups.splice(to, 0, moved);
  return { ...layout, groups: groups };
}

export function createGroup(
  layout: RoomLayout,
  name = i18n.t("rooms.group.defaultNewName"),
): RoomLayout {
  return {
    ...layout,
    groups: [
      ...layout.groups,
      {
        id: groupId(),
        groupName: validName(name, i18n.t("rooms.group.defaultNewName")),
        rooms: [],
      },
    ],
  };
}

export function renameGroup(
  layout: RoomLayout,
  id: string,
  name: string,
): RoomLayout {
  return {
    ...layout,
    groups: layout.groups.map((group) =>
      group.id === id ? { ...group, groupName: validName(name, group.groupName) } : group,
    ),
  };
}

/**
 * Deleting the group does not delete the room: they return to "No group".
 */
export function removeGroup(layout: RoomLayout, id: string): RoomLayout {
  const group = layout.groups.find((item) => item.id === id);
  if (!group) return layout;
  return {
    ...layout,
    groups: layout.groups.filter((item) => item.id !== id),
    loose: [...layout.loose, ...group.rooms],
  };
}
