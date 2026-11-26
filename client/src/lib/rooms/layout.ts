// Sidebar groups, like in Discord: each group is a list of rooms —
// voice and text mixed, in whatever order the person wants. The layout is from the server
// (everyone sees the same, and only the Owner/Administrator edits); what is kept
// here it's just the local cache, so the list appears correctly on the first painting.
// Room that has not yet been placed is in "No group", from where it can be
// dragged anywhere.
import { STORAGE } from "@/config";
import { i18n } from "@/i18n";
import type { RoomGroup, RoomLayout } from "@/types/signaling-internal";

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
    ) as Partial<RoomLayout> | null;
    if (!stored || !Array.isArray(stored.grupos)) return null;
    const seen = new Set<string>();
    const groups: RoomGroup[] = [];
    for (const raw of stored.grupos) {
      const group = raw as Partial<RoomGroup>;
      const id =
        typeof group?.id === "string" && group.id && group.id !== NO_GROUP
          ? group.id
          : groupId();
      if (seen.has(id)) continue;
      seen.add(id);
      groups.push({
        id,
        nome: validName(group?.nome),
        salas: validCodes(group?.salas),
        // The exceptions of the group travel together (the server sends only to those who
        // organizes); Here it is cache, and the server is the one who actually validates it.
        ...(group?.permissoes && typeof group.permissoes === "object"
          ? { permissoes: group.permissoes }
          : {}),
      });
    }
    return { grupos: groups, soltas: validCodes(stored.soltas) };
  } catch {
    return null;
  }
}

export function saveLayout(layout: RoomLayout): void {
  try {
    localStorage.setItem(STORAGE.roomGroups, JSON.stringify(layout));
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
export function defaultLayout(rooms: { code: string; tipo?: "voz" | "texto" }[]): RoomLayout {
  const old = oldOrder();
  const voice = bySavedOrder(
    rooms.filter((item) => item.tipo !== "texto"),
    old?.voz,
  ).map((item) => item.code);
  const text = bySavedOrder(
    rooms.filter((item) => item.tipo === "texto"),
    old?.texto,
  ).map((item) => item.code);
  const groups: RoomGroup[] = [];
  if (voice.length)
    groups.push({
      id: groupId(),
      nome: i18n.t("rooms.group.defaultVoice"),
      salas: voice,
    });
  if (text.length)
    groups.push({
      id: groupId(),
      nome: i18n.t("rooms.group.defaultText"),
      salas: text,
    });
  return { grupos: groups, soltas: [] };
}

/**
 * Room that appeared later (created or released by permission) is left without a group.
 */
export function fitNewRooms(
  layout: RoomLayout,
  rooms: { code: string }[],
): RoomLayout {
  const known = new Set(layout.soltas);
  for (const group of layout.grupos) for (const code of group.salas) known.add(code);
  const newRooms = rooms.map((item) => item.code).filter((code) => !known.has(code));
  if (!newRooms.length) return layout;
  return { ...layout, soltas: [...layout.soltas, ...newRooms] };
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
  const groups = layout.grupos.map((group) => {
    const items = group.salas
      .map((code) => byCode.get(code))
      .filter((item): item is T => Boolean(item));
    for (const item of items) placed.add(item.code);
    return { group, items };
  });
  const loose: T[] = [];
  for (const code of layout.soltas) {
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
  const currentGroup = layout.grupos.find((group) => group.salas.includes(code));
  const currentList = currentGroup
    ? currentGroup.salas
    : layout.soltas.includes(code)
      ? layout.soltas
      : null;
  if (!currentList) return layout;
  // It's already exactly there: nothing changes (and the drag doesn't keep re-rendering).
  const following = currentList[currentList.indexOf(code) + 1];
  if ((currentGroup?.id ?? NO_GROUP) === destination && following === before) return layout;

  const groups = layout.grupos.map((group) => ({
    ...group,
    salas: group.salas.filter((item) => item !== code),
  }));
  const loose = layout.soltas.filter((item) => item !== code);
  if (destination === NO_GROUP) {
    const index = before ? loose.indexOf(before) : -1;
    if (index >= 0) loose.splice(index, 0, code);
    else loose.push(code);
    return { ...layout, grupos: groups, soltas: loose };
  }
  const target = groups.find((group) => group.id === destination);
  if (!target) return layout;
  const index = before ? target.salas.indexOf(before) : -1;
  if (index >= 0) target.salas.splice(index, 0, code);
  else target.salas.push(code);
  return { ...layout, grupos: groups, soltas: loose };
}

/**
 * ↑/↓: moves up or down one role within the same group.
 */
export function moveInList(
  layout: RoomLayout,
  code: string,
  step: -1 | 1,
): RoomLayout {
  const group = layout.grupos.find((item) => item.salas.includes(code));
  if (group) {
    const de = group.salas.indexOf(code);
    const to = de + step;
    if (to < 0 || to >= group.salas.length) return layout;
    const rooms = [...group.salas];
    rooms.splice(de, 1);
    rooms.splice(to, 0, code);
    return {
      ...layout,
      grupos: layout.grupos.map((item) =>
        item.id === group.id ? { ...item, salas: rooms } : item,
      ),
    };
  }
  const from = layout.soltas.indexOf(code);
  const to = from + step;
  if (from < 0 || to < 0 || to >= layout.soltas.length) return layout;
  const loose = [...layout.soltas];
  loose.splice(from, 1);
  loose.splice(to, 0, code);
  return { ...layout, soltas: loose };
}

/**
 * Ctrl+↑/↓: change group, entering the end of the neighboring group.
 */
export function moveFromGroup(
  layout: RoomLayout,
  code: string,
  step: -1 | 1,
): RoomLayout {
  const destinations = [...layout.grupos.map((group) => group.id), NO_GROUP];
  const current =
    layout.grupos.find((group) => group.salas.includes(code))?.id ??
    (layout.soltas.includes(code) ? NO_GROUP : null);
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
  const group = layout.grupos.find((item) => item.id === id);
  if (!group) return layout;
  const remaining = layout.grupos.filter((item) => item.id !== id);
  if (!before) return { ...layout, grupos: [...remaining, group] };
  const index = remaining.findIndex((item) => item.id === before);
  if (index < 0) return layout;
  const groups = [...remaining];
  groups.splice(index, 0, group);
  return { ...layout, grupos: groups };
}

/**
 * ↑/↓ in the group header: move up or down one role.
 */
export function moveGroupInList(
  layout: RoomLayout,
  id: string,
  step: -1 | 1,
): RoomLayout {
  const from = layout.grupos.findIndex((group) => group.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= layout.grupos.length) return layout;
  const groups = [...layout.grupos];
  const [moved] = groups.splice(from, 1);
  if (!moved) return layout;
  groups.splice(to, 0, moved);
  return { ...layout, grupos: groups };
}

export function createGroup(
  layout: RoomLayout,
  name = i18n.t("rooms.group.defaultNewName"),
): RoomLayout {
  return {
    ...layout,
    grupos: [
      ...layout.grupos,
      {
        id: groupId(),
        nome: validName(name, i18n.t("rooms.group.defaultNewName")),
        salas: [],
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
    grupos: layout.grupos.map((group) =>
      group.id === id ? { ...group, nome: validName(name, group.nome) } : group,
    ),
  };
}

/**
 * Deleting the group does not delete the room: they return to "No group".
 */
export function removeGroup(layout: RoomLayout, id: string): RoomLayout {
  const group = layout.grupos.find((item) => item.id === id);
  if (!group) return layout;
  return {
    ...layout,
    grupos: layout.grupos.filter((item) => item.id !== id),
    soltas: [...layout.soltas, ...group.salas],
  };
}
