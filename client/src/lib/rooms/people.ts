// Who sees each channel: asks the server for the channel that already exists and saves it
// in the store. Stays out of lib/rooms/client.ts (permissions) on purpose — a
// The list is public to anyone who sees the room and is not managed.
import { usePeople } from "@/stores/people";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface PeopleChannel {
  aoReceber: (ouvinte: (mensagem: ServerMessage) => void) => () => void;
  enviar: (mensagem: ClientMessage) => void;
}

let ligacao: PeopleChannel | null = null;

export function connectPeople({ canal }: { canal: PeopleChannel }): () => void {
  ligacao = canal;
  const people = () => usePeople.getState();
  const desligar = canal.aoReceber((message) => {
    switch (message.type) {
      case "sala:pessoas":
        people().aplicar(message.code, message.pessoas ?? [], message.erro ?? null);
        return;
      case "sala-apagada":
        people().esquecer(message.code);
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
    desligar();
    if (ligacao === canal) ligacao = null;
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
  if (!ligacao) return;
  const key = code ?? "";
  const state = usePeople.getState();
  if (!force && state.listas[key] && !state.erro[key]) return;
  state.carregar(key);
  subscribe(key);
}

/** Sends the request without touching the store (used by the resubscription). */
function subscribe(key: string): void {
  if (!ligacao) return;
  if (key) ligacao.enviar({ type: "sala:pessoas", code: key });
  else ligacao.enviar({ type: "pessoas:servidor" });
}

/**
 * Re-sends the subscription for every list already in memory. The server keeps
 * subscriptions only while the same socket (or the resumed seat) lives; after a
 * reconnect that could not resume, presence updates would never arrive again.
 */
export function resubscribePeople(): void {
  for (const code of Object.keys(usePeople.getState().listas)) subscribe(code);
}
