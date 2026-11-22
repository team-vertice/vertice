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
  if (bytes.length >= 16) segredoInterno = bytes;
}

function segredoDaSala(code) {
  return createHmac("sha256", segredoInterno)
    .update(`vertice-vpn:${String(code ?? "").toUpperCase()}`)
    .digest("base64url");
}

const providers = {
  nuvia: {
    id: "nuvia",
    // The room code is unique in Vértice; prefixing keeps the Nuuvia room
    // namespace from colliding with an unrelated room with the same code.
    networkId: (code) => `vertice-${String(code ?? "").toUpperCase()}`,
    // A private room already made everyone type the password, so the agent can
    // derive the tunnel key from it. Public rooms get an internal key.
    secretMode: (room) => (room?.senha ? "room-password" : "internal"),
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
