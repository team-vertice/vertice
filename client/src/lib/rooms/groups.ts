// Sidebar groups for the channel that already exists: requests the layout from the server,
// saves what arrives and sends back what the Owner/Administrator changed. The cache
// location is updated together, for the next opening already design the groups.
import { saveLayout, type RoomLayout } from "@/lib/rooms/layout";
import { useGroups } from "@/stores/groups";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface GroupsChannel {
  onMessage: (listener: (message: ServerMessage) => void) => () => void;
  send: (message: ClientMessage) => void;
}

let connection: GroupsChannel | null = null;

export function connectGroups({ channel }: { channel: GroupsChannel }): () => void {
  connection = channel;
  const groups = () => useGroups.getState();
  const unsubscribe = channel.onMessage((message) => {
    if (message.type !== "sala:grupos") return;
    groups().apply(message.layout ?? null, Boolean(message.podeEditar));
    // Cache: the next time you open the list, it already contains the right groups.
    if (message.layout) saveLayout(message.layout);
  });
  return () => {
    unsubscribe();
    if (connection === channel) connection = null;
  };
}

/**
 * Ask for the layout (the server also sends it itself after login).
 */
export function requestGroups(): void {
  connection?.send({ type: "sala:grupos" });
}

/**
 * Only Owner/Administrator calls this. The screen changes on the fly (optimistic) and the
 * server confirms by distributing the clean layout to everyone.
 */
export function saveGroups(layout: RoomLayout): void {
  if (!useGroups.getState().canEdit) return;
  useGroups.getState().set(layout);
  saveLayout(layout);
  connection?.send({ type: "sala:grupos:salvar", layout });
}
