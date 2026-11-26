// Who sees each channel: asks the server for the channel that already exists and saves it
// in the store. Stays out of lib/rooms/client.ts (permissions) on purpose — a
// The list is public to anyone who sees the room and is not managed.
import { usePeople } from "@/stores/people";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface PeopleChannel {
  onMessage: (listener: (message: ServerMessage) => void) => () => void;
  send: (message: ClientMessage) => void;
}

let connection: PeopleChannel | null = null;

export function connectPeople({ channel }: { channel: PeopleChannel }): () => void {
  connection = channel;
  const people = () => usePeople.getState();
  const unsubscribe = channel.onMessage((message) => {
    switch (message.type) {
      case "sala:pessoas":
        people().apply(message.code, message.pessoas ?? [], message.erro ?? null);
        return;
      case "sala-apagada":
        people().forget(message.code);
        return;
      // A new socket starts without subscriptions: the server only remembers
      // which lists this person watches when the seat is resumed. Asking again
      // when authentication completes keeps presence alive across reconnects
      // (server restart, expired seat, a connection that stayed on the home).
      case "auth":
      case "authenticated":
      case "retomado":
        resubscribePeople();
        return;
    }
  });
  return () => {
    unsubscribe();
    if (connection === channel) connection = null;
  };
}

/**
 * Ask for the room list. The server responds and starts notifying you of changes
 * (entered, left, went offline) for the same `sala:pessoas`, so a list already
 * received does not need to be requested again — only when the previous request failed.
 */
export function requestPeople(
  code: string | null,
  { force = false }: { force?: boolean } = {},
): void {
  if (!connection) return;
  const key = code ?? "";
  const state = usePeople.getState();
  if (!force && state.lists[key] && !state.error[key]) return;
  state.load(key);
  subscribe(key);
}

/** Sends the request without touching the store (used by the resubscription). */
function subscribe(key: string): void {
  if (!connection) return;
  if (key) connection.send({ type: "sala:pessoas", code: key });
  else connection.send({ type: "pessoas:servidor" });
}

/**
 * Re-sends the subscription for every list already in memory. The server keeps
 * subscriptions only while the same socket (or the resumed seat) lives; after a
 * reconnect that could not resume, presence updates would never arrive again.
 */
export function resubscribePeople(): void {
  for (const code of Object.keys(usePeople.getState().lists)) subscribe(code);
}
