// Sidebar groups for the channel that already exists: requests the layout from the server,
// saves what arrives and sends back what the Owner/Administrator changed. The cache
// location is updated together, for the next opening already design the groups.
import { saveLayout, type RoomLayout } from "@/lib/rooms/layout";
import { useGroups } from "@/stores/groups";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface GroupsChannel {
  aoReceber: (ouvinte: (mensagem: ServerMessage) => void) => () => void;
  enviar: (mensagem: ClientMessage) => void;
}

let ligacao: GroupsChannel | null = null;

export function connectGroups({ canal }: { canal: GroupsChannel }): () => void {
  ligacao = canal;
  const groups = () => useGroups.getState();
  const desligar = canal.aoReceber((message) => {
    if (message.type !== "sala:grupos") return;
    groups().aplicar(message.layout ?? null, Boolean(message.podeEditar));
    // Cache: the next time you open the list, it already contains the right groups.
    if (message.layout) saveLayout(message.layout);
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/**
 * Ask for the layout (the server also sends it itself after login).
 */
export function requestGroups(): void {
  ligacao?.enviar({ type: "sala:grupos" });
}

/**
 * Only Owner/Administrator calls this. The screen changes on the fly (optimistic) and the
 * server confirms by distributing the clean layout to everyone.
 */
export function saveGroups(layout: RoomLayout): void {
  if (!useGroups.getState().podeEditar) return;
  useGroups.getState().definir(layout);
  saveLayout(layout);
  ligacao?.enviar({ type: "sala:grupos:salvar", layout });
}
