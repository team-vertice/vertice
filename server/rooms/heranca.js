// Group permissions and inheritance: the group stores exceptions like a room, and the
// room inside it can inherit them — or not. Pure module, so the rule
// tests do not need a socket or a database.
//
// When the room inherits, the calculation is per target and per key: the room's exception wins
// over the group's, and what the room does not specify falls back to the group's. It is the same idea
// as Discord with categories, except inheritance is optional and reversible.
import { limparPermissoesDeSala } from "../accounts/permissoes-de-sala.js";

/** Group the room is in, if it is in one. */
export function grupoDaSala(layout, code) {
  const alvo = String(code ?? "").toUpperCase();
  if (!alvo) return null;
  for (const group of layout?.grupos ?? []) {
    if ((group.salas ?? []).includes(alvo)) return group;
  }
  return null;
}

/**
 * Exceptions that apply to the room: the group's (if it inherits) with its own
 * on top. Without inheritance, or without a group, it is only what is on the room.
 */
export function permissoesEfetivas(room, layout) {
  const proprias = limparPermissoesDeSala(room?.permissoes);
  if (!room?.herdaGrupo) return proprias;
  const doGrupo = limparPermissoesDeSala(grupoDaSala(layout, room.code)?.permissoes);
  if (Object.keys(doGrupo).length === 0) return proprias;

  const efetivas = {};
  for (const [alvo, valores] of Object.entries(doGrupo)) efetivas[alvo] = { ...valores };
  for (const [alvo, valores] of Object.entries(proprias)) {
    efetivas[alvo] = { ...(efetivas[alvo] ?? {}), ...valores };
  }
  return efetivas;
}
