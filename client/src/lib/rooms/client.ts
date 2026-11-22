// Permissions per room on the client side: protocol `sala:*` speaks over the channel
// that already exists and combines what arrives at the store. It just depends on the channel interface.
import { translateServerMessage } from "@/lib/serverMessages";
import { useRoomPermissions } from "@/stores/roomPermissions";
import type { RoomPermission, PermissionValue } from "@/types/roles";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface RoomsChannel {
  aoReceber: (ouvinte: (mensagem: ServerMessage) => void) => () => void;
  enviar: (mensagem: ClientMessage) => void;
}

let ligacao: RoomsChannel | null = null;

export function connectRoomPermissions({ canal }: { canal: RoomsChannel }): () => void {
  ligacao = canal;
  const permissions = () => useRoomPermissions.getState();
  const desligar = canal.aoReceber((message) => {
    switch (message.type) {
      case "sala:permissoes":
        permissions().aplicar({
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
        permissions().aplicar({
          alvo: { tipo: "grupo", id: message.grupoId, nome: message.nome },
          permissoes: message.permissoes,
          catalogo: message.catalogo,
          cargos: message.cargos,
          membros: message.membros,
        });
        return;
      case "sala:erro":
        permissions().definirErro(
          translateServerMessage(message.message),
        );
        return;
      case "sala:rede:estado":
        // The network update was accepted; the same message also refreshes
        // the room badge through the regular room list.
        permissions().definirSalvando(false);
        return;
      case "sala-apagada": {
        // The deleted room no longer has permissions to show.
        const aberto = permissions().alvo;
        if (aberto?.tipo === "sala" && aberto.id === message.code) permissions().fechar();
        return;
      }
    }
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/**
 * Open a room screen and ask the server for the exception map.
 */
export function openRoomPermissions(code: string): void {
  useRoomPermissions.getState().abrir({ tipo: "sala", id: code });
  ligacao?.enviar({ type: "sala:permissoes", code });
}

/**
 * Opens a group's exceptions screen — those that its rooms can inherit.
 * Only Owner/Administrator gets here (the server checks again).
 */
export function openGroupPermissions(grupoId: string, name: string): void {
  useRoomPermissions.getState().abrir({ tipo: "grupo", id: grupoId, nome: name });
  ligacao?.enviar({ type: "sala:grupo:permissoes", grupoId });
}

export function closeRoomPermissions(): void {
  useRoomPermissions.getState().fechar();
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
  state.definirErro(null);
  state.definirSalvando(true);
  ligacao?.enviar({ type: "sala:permissao", code, alvo, chave: key, valor: value });
}

/**
 * Same thing in the group: it applies to all rooms that inherit from it.
 */
export function setGroupPermission(
  grupoId: string,
  alvo: string,
  key: RoomPermission,
  value: PermissionValue | null,
): void {
  const state = useRoomPermissions.getState();
  state.definirErro(null);
  state.definirSalvando(true);
  ligacao?.enviar({ type: "sala:grupo:permissao", grupoId, alvo, chave: key, valor: value });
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
  state.definirErro(null);
  state.definirSalvando(true);
  ligacao?.enviar({
    type: "sala:rede:definir",
    code,
    ativo: Boolean(vpn.ativo),
    capacidade: vpn.capacidade,
  });
}

export function setRoomInheritance(code: string, herdar: boolean): void {
  const state = useRoomPermissions.getState();
  state.definirErro(null);
  state.definirSalvando(true);
  ligacao?.enviar({ type: "sala:herdar", code, herdar });
}

/**
 * Erase the room once and for all. Whoever is inside receives `sala-apagada` from the server.
 */
export function deleteRoom(code: string): void {
  ligacao?.enviar({ type: "sala:deleteMessage", code });
}
