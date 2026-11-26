// Permissions per room on the client side: protocol `sala:*` speaks over the channel
// that already exists and combines what arrives at the store. It just depends on the channel interface.
import { translateServerMessage } from "@/lib/serverMessages";
import { useRoomPermissions } from "@/stores/roomPermissions";
import type { RoomPermission, PermissionValue } from "@/types/roles";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface RoomsChannel {
  onMessage: (listener: (message: ServerMessage) => void) => () => void;
  send: (message: ClientMessage) => void;
}

let connection: RoomsChannel | null = null;

export function connectRoomPermissions({ channel }: { channel: RoomsChannel }): () => void {
  connection = channel;
  const permissions = () => useRoomPermissions.getState();
  const unsubscribe = channel.onMessage((message) => {
    switch (message.type) {
      case "sala:permissoes":
        permissions().apply({
          alvo: { tipo: "sala", id: message.code },
          permanente: message.permanente,
          herdaGrupo: message.herdaGrupo,
          grupo: message.grupo,
          permissoes: message.permissoes,
          catalogo: message.catalogo,
          cargos: message.cargos,
          membros: message.membros,
        });
        return;
      case "sala:grupo:permissoes":
        permissions().apply({
          alvo: { tipo: "grupo", id: message.grupoId, nome: message.nome },
          permissoes: message.permissoes,
          catalogo: message.catalogo,
          cargos: message.cargos,
          membros: message.membros,
        });
        return;
      case "sala:erro":
        permissions().setError(
          translateServerMessage(message.message),
        );
        return;
      case "sala:rede:estado":
        // The network update was accepted; the same message also refreshes
        // the room badge through the regular room list.
        permissions().setSaving(false);
        return;
      case "room-apagada": {
        // The deleted room no longer has permissions to show.
        const aberto = permissions().target;
        if (aberto?.type === "room" && aberto.id === message.code) permissions().close();
        return;
      }
    }
  });
  return () => {
    unsubscribe();
    if (connection === channel) connection = null;
  };
}

/**
 * Open a room screen and ask the server for the exception map.
 */
export function openRoomPermissions(code: string): void {
  useRoomPermissions.getState().open({ type: "room", id: code });
  connection?.send({ type: "sala:permissoes", code });
}

/**
 * Opens a group's exceptions screen — those that its rooms can inherit.
 * Only Owner/Administrator gets here (the server checks again).
 */
export function openGroupPermissions(groupId: string, name: string): void {
  useRoomPermissions.getState().open({ type: "group", id: groupId, name });
  connection?.send({ type: "sala:grupo:permissoes", grupoId: groupId });
}

export function closeRoomPermissions(): void {
  useRoomPermissions.getState().close();
}

/**
 * `valor: null` inherits again. The server responds with the map already updated.
 */
export function setRoomPermission(
  code: string,
  alvo: string,
  key: RoomPermission,
  value: PermissionValue | null,
): void {
  const state = useRoomPermissions.getState();
  state.setError(null);
  state.setSaving(true);
  connection?.send({ type: "sala:permissao", code, alvo, chave: key, valor: value });
}

/**
 * Same thing in the group: it applies to all rooms that inherit from it.
 */
export function setGroupPermission(
  groupId: string,
  alvo: string,
  key: RoomPermission,
  value: PermissionValue | null,
): void {
  const state = useRoomPermissions.getState();
  state.setError(null);
  state.setSaving(true);
  connection?.send({ type: "sala:grupo:permissao", grupoId: groupId, alvo, chave: key, valor: value });
}

/**
 * Turns group inheritance on/off in this room. It is an option separate from the room and
 * can be reversed at any time — turning off only the value that is
 * in the room itself.
 */
export function setRoomVpn(
  code: string,
  vpn: { ativo: boolean; capacidade: number },
): void {
  const state = useRoomPermissions.getState();
  state.setError(null);
  state.setSaving(true);
  connection?.send({
    type: "sala:rede:definir",
    code,
    ativo: Boolean(vpn.ativo),
    capacidade: vpn.capacidade,
  });
}

export function setRoomInheritance(code: string, herdar: boolean): void {
  const state = useRoomPermissions.getState();
  state.setError(null);
  state.setSaving(true);
  connection?.send({ type: "sala:herdar", code, herdar });
}

/**
 * Erase the room once and for all. Whoever is inside receives `room-apagada` from the server.
 */
export function deleteRoom(code: string): void {
  connection?.send({ type: "sala:deleteMessage", code });
}
