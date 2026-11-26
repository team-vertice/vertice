// Commands that the bots on each channel announce: ask the server and save in the
// store. It is next to `people.ts` because the path is the same — whoever sees
// the room asks, and the server responds via the same signaling channel.
import { useCommands } from "@/stores/commands";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface CommandsChannel {
  onMessage: (listener: (message: ServerMessage) => void) => () => void;
  send: (message: ClientMessage) => void;
}

let connection: CommandsChannel | null = null;
/** Room asked before the signaling channel existed (the composer can mount first). */
let pending: string | null = null;

export function connectCommands({ channel }: { channel: CommandsChannel }): () => void {
  connection = channel;
  const commands = () => useCommands.getState();
  const unsubscribe = channel.onMessage((message) => {
    switch (message.type) {
      case "sala:comandos":
        commands().apply(message.code, message.bots ?? []);
        return;
      case "room-apagada":
        commands().forget(message.code);
        return;
    }
  });
  // The composer asks when the room opens; if that happened before the socket
  // was registered, the request was queued instead of lost.
  if (pending) {
    const code = pending;
    pending = null;
    requestCommands(code);
  }
  return () => {
    unsubscribe();
    if (connection === channel) connection = null;
  };
}

/**
 * Asks for channel commands. Unlike the list of people, this list changes
 * when a bot connects or registers a new command — that's why the request is
 * repeated each time autocomplete is opened, and not just the first time.
 */
export function requestCommands(code: string): void {
  if (!code) return;
  useCommands.getState().load(code);
  if (!connection) {
    pending = code;
    return;
  }
  connection.send({ type: "sala:comandos", code });
}
