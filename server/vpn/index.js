// Room VPN state. This module is provider-agnostic on purpose: the server
// stores only the network id, capacity and whether it is enabled. The actual
// tunnel (Nuuvia) lives in the desktop agent; the server never imports it.
import { createHmac, randomBytes } from "node:crypto";

export const VPN_PROVIDER = "nuvia";
export const VPN_MIN_CAPACITY = 2;
export const VPN_MAX_CAPACITY = 8;
export const VPN_DEFAULT_CAPACITY = 8;

// One server-wide key derives the internal password of public rooms. It is
// stable across restarts, so the Nuuvia relay room keeps working; a change
// rotates every public room at once.
let segredoInterno = randomBytes(32);

export function definirSegredoInterno(chave) {
  if (!chave) return;
  const bytes = Buffer.isBuffer(chave) ? chave : Buffer.from(String(chave));
  if (bytes.length < 16) {
    console.warn(
      "[vpn] VERTICE_VPN_SECRET shorter than 16 bytes; it was ignored and the key file is used",
    );
    return;
  }
  segredoInterno = bytes;
}

function segredoDaSala(code) {
  return createHmac("sha256", segredoInterno)
    .update(`vertice-vpn:${String(code ?? "").toUpperCase()}`)
    .digest("base64url");
}

// Optional /16 base of the mesh (default 10.240.0.0/16). Normalized here so
// both the credentials and the room fingerprint use the same value. Avoids a
// collision with the client's LAN or another VPN that already uses 10.240.
let avisoDeSubnet = false;
export function subRedeDaMesh() {
  const raw = process.env.VERTICE_VPN_SUBNET?.trim();
  if (!raw) return null;
  const match = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}(\/16)?$/.exec(raw);
  if (!match || Number(match[1]) > 255 || Number(match[2]) > 255) {
    if (!avisoDeSubnet) {
      avisoDeSubnet = true;
      console.warn(
        `[vpn] ignoring invalid VERTICE_VPN_SUBNET=${raw} (expected a /16, e.g. 10.99.0.0/16)`,
      );
    }
    return null;
  }
  return `${Number(match[1])}.${Number(match[2])}.0.0/16`;
}

// The Nuuvia relay binds a room token to the secret that created the room. Two
// servers with different keys (dev and production) must not share the same
// network id, or the second one gets "403 invalid room token". The fingerprint
// scopes the room to this server's key and changes when the key rotates, which
// also gives the room a fresh token instead of reusing the old one. A custom
// mesh subnet is part of the fingerprint: replicas with different subnets would
// otherwise hand out peers that cannot route to each other.
export function assinaturaDaRede() {
  const subnet = subRedeDaMesh();
  return createHmac("sha256", segredoInterno)
    // With the default range the message stays byte-for-byte the old one, so
    // upgrading a rolling deployment does not rotate rooms between replicas.
    .update(subnet ? `vertice-network-id:${subnet}` : "vertice-network-id")
    .digest("hex")
    .slice(0, 10);
}

const providers = {
  nuvia: {
    id: "nuvia",
    // Server-scoped namespace: `vertice-<key fingerprint>-<CODE>`. The code
    // alone would collide across servers/keys (see assinaturaDaRede).
    networkId: (code) =>
      `vertice-${assinaturaDaRede()}-${String(code ?? "").toUpperCase()}`,
    // A private room already made everyone type the password, so the agent can
    // derive the tunnel key from it. Public rooms get an internal key.
    secretMode: (room) => (room?.senha ? "room-password" : "internal"),
    // Optional relay endpoint (self-hosted nuvia-server or one reachable on
    // the network). The client starts the agent with `--server=<this>`.
    // Getters read the environment on every call instead of freezing the
    // value at import time, which also makes the tests deterministic.
    get server() {
      return process.env.VERTICE_VPN_RELAY ?? process.env.NUVIA_SERVER_URL ?? null;
    },
    // Relay UDP side (`host:port`). Needed when the relay listens on 443/UDP
    // or any port other than the default 8443. A bare port (`443`) is expanded
    // with the HTTP relay host, which is the common case.
    get serverUdp() {
      const raw = process.env.VERTICE_VPN_UDP?.trim();
      if (!raw) return null;
      if (/^\d+$/.test(raw)) {
        try {
          return `${new URL(this.server).hostname}:${raw}`;
        } catch {
          return null;
        }
      }
      return raw;
    },
    // /16 base of the mesh (default 10.240.0.0/16), normalized by the same
    // helper used in the room fingerprint. Accepts `10.99.0.0` or
    // `10.99.0.0/16`.
    get subnet() {
      return subRedeDaMesh();
    },
  },
};

export function providerFor(id = VPN_PROVIDER) {
  return providers[id] ?? providers[VPN_PROVIDER];
}

export function normalizarCapacidade(value, fallback = VPN_DEFAULT_CAPACITY) {
  const numero = Number(value);
  if (!Number.isFinite(numero)) return fallback;
  return Math.min(
    VPN_MAX_CAPACITY,
    Math.max(VPN_MIN_CAPACITY, Math.floor(numero)),
  );
}

/**
 * Creates the in-memory state. The internal key is intentionally not persisted:
 * a server restart drops every call, so regenerating it is safe and the secret
 * never sits in the database.
 */
export function criarRedeDaSala(
  room,
  {
    ativo = false,
    capacidade = VPN_DEFAULT_CAPACITY,
    provider = VPN_PROVIDER,
  } = {},
) {
  const p = providerFor(provider);
  return {
    provider: p.id,
    networkId: p.networkId(room.code),
    ativo: Boolean(ativo),
    capacidade: normalizarCapacidade(capacidade),
    secret: segredoDaSala(room.code),
    criadaEm: Date.now(),
  };
}

export function contarConectados(room) {
  let total = 0;
  for (const membro of room?.members?.values() ?? []) {
    if (membro?.vpnConectado) total += 1;
  }
  return total;
}

export function redePublica(room) {
  const rede = room?.rede;
  return {
    ativo: Boolean(rede?.ativo),
    capacidade: rede?.capacidade ?? 0,
    provider: rede?.provider ?? VPN_PROVIDER,
    // Same id the credentials carry. An already-connected client compares it
    // and reconnects when the server key (and therefore the relay room) changes.
    networkId: rede?.networkId,
    conectados: contarConectados(room),
  };
}

/**
 * Whether this member can join the tunnel. The room itself has no limit: only
 * the number of people connected to the VPN is bounded by `capacidade`.
 */
export function temEspacoNaVpn(room, member) {
  if (!room?.rede?.ativo) return false;
  if (member?.vpnConectado) return true;
  if (member?.socket?.bot || member?.socket?.conta?.bot) return false;
  return contarConectados(room) < room.rede.capacidade;
}

/** Credentials for one member. Never includes a password of a private room. */
export function credenciaisDeRede(room) {
  const rede = room?.rede;
  if (!rede?.ativo) return null;
  const p = providerFor(rede.provider);
  const secretMode = p.secretMode(room);
  return {
    code: room.code,
    provider: p.id,
    networkId: rede.networkId,
    capacidade: rede.capacidade,
    secretMode,
    ...(p.server ? { server: p.server } : {}),
    ...(p.serverUdp ? { serverUdp: p.serverUdp } : {}),
    ...(p.subnet ? { subnet: p.subnet } : {}),
    ...(secretMode === "internal" ? { secret: rede.secret } : {}),
  };
}

/** Fields persisted in room_networks (never the secret). */
export function redeParaBanco(room) {
  const rede = room?.rede;
  if (!rede) return null;
  return {
    roomCode: room.code,
    provider: rede.provider,
    networkId: rede.networkId,
    capacity: rede.capacidade,
    enabled: rede.ativo,
    createdAt: rede.criadaEm ?? Date.now(),
    updatedAt: Date.now(),
  };
}
