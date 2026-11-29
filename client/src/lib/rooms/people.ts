// Who sees each channel: asks the server for the channel that already exists and saves it
// in the store. Stays out of lib/rooms/client.ts (permissions) on purpose — a
// The list is public to anyone who sees the room and is not managed.
import { usePeople } from "@/stores/people";
import type { RoleSummary } from "@/types/roles";
import type {
  ChannelPerson,
  ClientMessage,
  ServerMessage,
} from "@/types/signaling";

export interface PeopleChannel {
  onMessage: (listener: (message: ServerMessage) => void) => () => void;
  send: (message: ClientMessage) => void;
}

let connection: PeopleChannel | null = null;

/**
 * The server-wide list from older servers still uses the internal names
 * (`usuario`, `exibicao`, `contaId`, `cargo`). The room list has used the
 * English contract for longer, so only the initial screen lost its names.
 */
interface LegacyRole {
  id?: string;
  name?: string;
  nome?: string;
  color?: string;
  cor?: string;
  system?: boolean;
  sistema?: boolean;
  owner?: boolean;
  dono?: boolean;
}

type LegacyPerson = Partial<ChannelPerson> & {
  usuario?: string;
  exibicao?: string;
  contaId?: string | null;
  visitante?: boolean;
  dono?: boolean;
  cargo?: LegacyRole | null;
  cargos?: LegacyRole[];
};

function legacyRoleSummary(role: LegacyRole | null | undefined): RoleSummary | null {
  if (!role) return null;
  const name = role.name ?? role.nome;
  if (!name) return null;
  return {
    name,
    color: role.color ?? role.cor ?? "var(--lime)",
    ...(role.id ? { id: role.id } : {}),
    ...(role.system ?? role.sistema ? { system: true } : {}),
    ...(role.owner ?? role.dono ? { owner: true } : {}),
  };
}

function normalizePerson(value: ChannelPerson | LegacyPerson): ChannelPerson {
  const raw = value as LegacyPerson;
  const legacy =
    "usuario" in raw ||
    "exibicao" in raw ||
    "contaId" in raw ||
    "visitante" in raw ||
    "dono" in raw ||
    "cargo" in raw ||
    "cargos" in raw;
  if (!legacy) return value as ChannelPerson;

  const userName = raw.userName ?? raw.usuario ?? "";
  const displayName = raw.displayName ?? raw.exibicao ?? userName;
  const role = raw.role ?? legacyRoleSummary(raw.cargo);
  const roles = raw.roles ?? (raw.cargos ?? []).map(legacyRoleSummary);
  return {
    accountId: raw.accountId ?? raw.contaId ?? null,
    userName,
    displayName,
    ...(raw.owner ?? raw.dono ? { owner: true } : {}),
    ...(role ? { role } : {}),
    online: Boolean(raw.online),
    status: raw.status ?? null,
    ...(raw.guest ?? raw.visitante ? { guest: true } : {}),
    ...(raw.bot ? { bot: true } : {}),
    avatar: raw.avatar ?? null,
    avatarMime: raw.avatarMime ?? null,
    roles: roles?.filter((item): item is RoleSummary => Boolean(item)) ?? [],
    serverMuted: Boolean(raw.serverMuted),
    serverDeafened: Boolean(raw.serverDeafened),
  };
}

export function connectPeople({ channel }: { channel: PeopleChannel }): () => void {
  connection = channel;
  const people = () => usePeople.getState();
  const unsubscribe = channel.onMessage((message) => {
    switch (message.type) {
      case "room:people":
        people().apply(
          message.code,
          (message.people ?? []).map(normalizePerson),
          message.error ?? null,
        );
        return;
      case "room-deleted":
        people().forget(message.code);
        return;
      // A new socket starts without subscriptions: the server only remembers
      // which lists this person watches when the seat is resumed. Asking again
      // when authentication completes keeps presence alive across reconnects
      // (server restart, expired seat, a connection that stayed on the home).
      case "auth":
      case "authenticated":
      case "resumed":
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
 * (entered, left, went offline) for the same `room:people`, so a list already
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
  if (key) connection.send({ type: "room:people", code: key });
  else connection.send({ type: "server:people" });
}

/**
 * Re-sends the subscription for every list already in memory. The server keeps
 * subscriptions only while the same socket (or the resumed seat) lives; after a
 * reconnect that could not resume, presence updates would never arrive again.
 */
export function resubscribePeople(): void {
  for (const code of Object.keys(usePeople.getState().lists)) subscribe(code);
}
