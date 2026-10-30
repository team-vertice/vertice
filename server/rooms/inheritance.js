// Group permissions and inheritance: the group stores exceptions like a room, and the
// room inside it can inherit them — or not. Pure module, so the rule
// tests do not need a socket or a database.
//
// When the room inherits, the calculation is per target and per key: the room's exception wins
// over the group's, and what the room does not specify falls back to the group's. It is the same idea
// as Discord with categories, except inheritance is optional and reversible.
import { cleanRoomPermissions } from "../accounts/room-permissions.js";

/** Group the room is in, if it is in one. */
export function groupOfRoom(layout, code) {
  const target = String(code ?? "").toUpperCase();
  if (!target) return null;
  for (const group of layout?.grupos ?? []) {
    if ((group.salas ?? []).includes(target)) return group;
  }
  return null;
}

/**
 * Exceptions that apply to the room: the group's (if it inherits) with its own
 * on top. Without inheritance, or without a group, it is only what is on the room.
 */
export function effectivePermissions(room, layout) {
  const own = cleanRoomPermissions(room?.permissoes);
  if (!room?.herdaGrupo) return own;
  const fromGroup = cleanRoomPermissions(groupOfRoom(layout, room.code)?.permissoes);
  if (Object.keys(fromGroup).length === 0) return own;

  const effective = {};
  for (const [target, values] of Object.entries(fromGroup)) effective[target] = { ...values };
  for (const [target, values] of Object.entries(own)) {
    effective[target] = { ...(effective[target] ?? {}), ...values };
  }
  return effective;
}
