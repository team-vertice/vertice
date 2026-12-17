// Sidebar group layout: who goes in each group and in what order.
//
// Lives on the server (everyone sees the same groups) and only Owner/Administrator
// changes it. Only the cleanup rules live here — the server calls `cleanLayout`
// before saving, so a malicious client cannot fill the database or
// repeat a room in two places.
import { cleanRoomPermissions } from "../accounts/room-permissions.js";
import { MAX_NAME, NO_GROUP } from "../../shared/rooms.js";

export { MAX_NAME, NO_GROUP };
export const MAX_GROUPS = 30;
export const MAX_ROOMS = 200;

const validId = /^[A-Za-z0-9_-]{1,32}$/;

const text = (raw, max = MAX_NAME) =>
  typeof raw === "string" ? raw.trim().slice(0, max) : "";

/**
 * The group's exceptions. Someone who only knows how to move rooms sends the layout without this field
 * — in that case what was already stored remains valid, instead of disappearing.
 */
function groupPermissions(item, previous) {
  const raw = item?.permissoes === undefined ? previous?.permissoes : item.permissoes;
  return cleanRoomPermissions(raw);
}

/**
 * Keeps only what makes sense: a valid, unique id, a human-sized name,
 * a room code (8 uppercase letters, as the server uses), no repeated room —
 * each appears in only one place — and the group's exceptions cleaned.
 */
export function cleanLayout(raw, previousList = []) {
  const groups = [];
  const ids = new Set();
  const used = new Set();
  const byId = new Map(
    (Array.isArray(previousList) ? previousList : []).map((item) => [item?.id, item]),
  );

  const recordRoom = (roomCode) => {
    const code = text(roomCode, 8).toUpperCase();
    if (!code || used.has(code) || code.length > 8) return null;
    used.add(code);
    return code;
  };

  for (const item of Array.isArray(raw?.grupos) ? raw.grupos.slice(0, MAX_GROUPS) : []) {
    const id = text(item?.id, 32);
    if (!validId.test(id) || ids.has(id) || id === NO_GROUP) continue;
    ids.add(id);
    const rooms = [];
    for (const roomCode of Array.isArray(item?.salas) ? item.salas : []) {
      if (rooms.length >= MAX_ROOMS) break;
      const code = recordRoom(roomCode);
      if (code) rooms.push(code);
    }
    const permissions = groupPermissions(item, byId.get(id));
    groups.push({
      id,
      nome: text(item?.nome) || "Group",
      salas: rooms,
      // A group with no exceptions does not carry the key: the layout stays lean and
      // whoever only wants to move rooms does not need to know this exists.
      ...(Object.keys(permissions).length > 0 ? { permissoes: permissions } : {}),
    });
  }

  const ungrouped = [];
  for (const roomCode of Array.isArray(raw?.soltas) ? raw.soltas : []) {
    if (ungrouped.length >= MAX_ROOMS) break;
    const code = recordRoom(roomCode);
    if (code) ungrouped.push(code);
  }

  return { grupos: groups, soltas: ungrouped };
}

/** Layout that came from the database (JSON) — garbage becomes `null`, and the client builds the default. */
export function readSavedLayout(value) {
  if (!value) return null;
  try {
    const read = JSON.parse(value);
    return read && Array.isArray(read.grupos) ? cleanLayout(read) : null;
  } catch {
    return null;
  }
}
