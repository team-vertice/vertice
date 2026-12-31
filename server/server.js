import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { networkInterfaces } from "node:os";
import { setDefaultResultOrder } from "node:dns";
import { WebSocketServer } from "ws";
import { createChat } from "./chat/index.js";
import { createEffects } from "./effects/index.js";
import { createAccounts } from "./accounts/index.js";
import { authorizeMessage, httpPolicy } from "./accounts/policies.js";
import {
  ROOM_KEYS,
  ROOM_PERMISSIONS,
  validTarget,
  readValue,
  cleanRoomPermissions,
  canInRoom,
} from "./accounts/room-permissions.js";
import { accountsConfig } from "./config/accounts.js";
import { instanceLanguage, normalizeLanguage } from "./config/language.js";
import {
  centralBaseUrl,
  centralIssuerAllowed,
  isOfficialServer,
  officialThemesBaseUrl,
} from "./config/official-provider.js";
import {
  daysUntil,
  cleanDisplayName,
  nextUsernameChange,
} from "./accounts/identity.js";
import { createAdmin } from "./admin/admin.js";
import { openPersistence } from "./admin/persistence.js";
import { createLog } from "./admin/log.js";
import { createBans, normalizeTag } from "./admin/bans.js";
import { createThemeStore } from "./themes/store.js";
import { createAccountThemes } from "./themes/accounts.js";
import { createThemeStorage } from "./themes/storage.js";
import { createHomeStore } from "./home/store.js";
import { createHomeStorage } from "./home/storage.js";
import { createHomeRoutes } from "./home/http.js";
import { createReleaseFeed, createReleaseRoutes } from "./releases.js";
import { createThemeRoutes } from "./themes/http.js";
import { createOfficialThemes } from "./themes/official.js";
import { createDiskStorage } from "./chat/storage.js";
import { createS3Storage } from "./chat/storage-s3.js";
import { sanitizeUpload } from "./uploads/sanitize.js";
import { createServerIdentity } from "./identity.js";
import {
  createHostIdentity,
  verifyHostDocument,
  verifyLinkToken,
} from "./host-identity.js";
import { createCentralLinks } from "./central-links.js";
import { createCentralAuthorize } from "./central-authorize.js";
import { createCentralFlow } from "./central-flow.js";
import { centralPageHtml } from "./central-page.js";
import { AVATAR_EXT, AVATAR_MIME } from "../shared/avatars.js";
import { createPreviewFetcher } from "./chat/preview.js";
import { botChannel, canJoinVoice } from "./bots/contract.js";
import { createBots } from "./bots/index.js";
import { createApps } from "./apps/index.js";
import { buildAppCatalog, createAppStore } from "./apps/store.js";
import { createAppRoutes } from "./apps/http.js";
import { createAppAudit } from "./apps/audit.js";
import { createOfficialApps } from "./apps/official.js";
import { createAppStorage } from "./apps/storage.js";
import { createDeveloperStore } from "./developer/store.js";
import { createDeveloperPanel } from "./developer/panel.js";
import { findBuiltinApp } from "../shared/apps.js";
import { PROTOCOL, compareVersions, versionAtLeast } from "../shared/version.js";

// Containers often get IPv6 records from DNS without a working IPv6 route.
// Node's fetch then fails before trying IPv4; this makes IPv4 come first.
setDefaultResultOrder("ipv4first");

import { resolveSecret } from "./accounts/index.js";
import { profilePosition } from "./accounts/roles.js";
import { createRoomPersistence } from "./rooms/persistence.js";
import { readSavedLayout, cleanLayout } from "./rooms/groups.js";
import { optimizeIceServers } from "./config/ice-selection.js";
import {
  VPN_DEFAULT_CAPACITY,
  VPN_MAX_CAPACITY,
  VPN_MIN_CAPACITY,
  createRoomNetwork,
  networkFingerprint,
  countConnected,
  networkCredentials,
  setInternalSecret,
  normalizeCapacity,
  networkForDatabase,
  publicNetwork,
  meshSubnet,
  hasVpnSpace,
} from "./vpn/index.js";
import { groupOfRoom, effectivePermissions } from "./rooms/inheritance.js";

const fallbackIceServers = [
  {
    urls: ["stun:stun.l.google.com:19302"],
  },
  { urls: ["stun:stun.cloudflare.com:3478"] },
];

// Cloudflare issues short-lived TURN credentials: they must be requested from
// its API, and a fixed URL is not enough. We cache the result until close to
// expiry — requesting on every connection would cost one call per person who
// joins, and the credential works for everyone.
const CLOUDFLARE_TTL = Number(process.env.CLOUDFLARE_TURN_TTL || 86400);
const CLOUDFLARE_BASE_URL =
  process.env.CLOUDFLARE_TURN_BASE || "https://rtc.live.cloudflare.com/v1";
let cloudflareCredential = null;
const CLOUDFLARE_TIMEOUT_MS = 5_000;
const CLOUDFLARE_RETRY_MS = 60_000;
let cloudflareFailureUntil = 0;
let cloudflareWarned = false;

/** Turns the generic "fetch failed" into the real network cause. */
function describeNetworkFailure(cause) {
  const detail = cause?.cause;
  const first = detail?.errors?.[0];
  const code = detail?.code ?? detail?.errno ?? first?.code ?? first?.errno;
  const message = detail?.message ?? first?.message ?? cause?.message;
  return [code, message].filter(Boolean).join(": ") || "unknown error";
}

/**
 * Port 53 comes back in Cloudflare's response, but browsers block it: the
 * URL waits until it times out. Removing it avoids candidates that only
 * delay the connection.
 */
function cleanIceServers(servers) {
  const valid = [];
  for (const server of servers ?? []) {
    const urls = []
      .concat(server.urls ?? [])
      .map((url) => String(url).trim())
      .filter((url) => url && !/:53(\?|$)/.test(url));
    if (!urls.length) continue;
    // A TURN URL without credentials makes the browser throw and lose the whole
    // peer connection. Drop just that entry and keep the rest.
    const hasTurn = urls.some((url) => /^turns?:/i.test(url));
    if (hasTurn && (!server.username || !server.credential)) continue;
    valid.push({ ...server, urls });
  }
  return optimizeIceServers(valid);
}

async function cloudflareTurn() {
  const key = process.env.CLOUDFLARE_TURN_KEY_ID;
  const token = process.env.CLOUDFLARE_TURN_API_TOKEN;
  // Either one alone is not enough; requiring both avoids a call that is
  // rejected before it starts.
  if (!key || !token) return null;

  if (cloudflareCredential && Date.now() < cloudflareCredential.vence)
    return cloudflareCredential.servidores;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CLOUDFLARE_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(
      `${CLOUDFLARE_BASE_URL}/turn/keys/${key}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ttl: CLOUDFLARE_TTL }),
        signal: controller.signal,
      },
    );
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok)
    throw new Error(
      `a Cloudflare recusou o pedido de credenciais (HTTP ${response.status})`,
    );

  // The response comes wrapped: { iceServers: [...] }. Returning the whole
  // wrapper would hand the browser an object where it expects a list.
  const body = await response.json();
  const servers = Array.isArray(body?.iceServers)
    ? body.iceServers
    : body?.iceServers
      ? [body.iceServers]
      : null;
  if (!servers?.length)
    throw new Error("Cloudflare responded without ICE servers");

  const cleanValues = cleanIceServers(servers);
  if (!cleanValues.length)
    throw new Error("Cloudflare responded without usable ICE servers");
  // Renew before expiry: a credential that expires mid-call drops the
  // stream.
  cloudflareCredential = {
    servidores: cleanValues,
    vence: Date.now() + Math.max(CLOUDFLARE_TTL - 300, 60) * 1000,
  };
  return cleanValues;
}

/**
 * Precedence order: an explicit list in ICE_SERVERS_JSON, then the self-hosted
 * TURN (TURN_URL/TURN_USER/TURN_PASSWORD, e.g. coturn), then Cloudflare TURN
 * when configured, and finally STUN only.
 *
 * No path may return empty: without an ICE list the browser does not even
 * try to connect.
 */
export async function getIceServers() {
  if (process.env.ICE_SERVERS_JSON) {
    try {
      const parsed = JSON.parse(process.env.ICE_SERVERS_JSON);
      const clean = Array.isArray(parsed) ? cleanIceServers(parsed) : [];
      if (clean.length) return clean;
      console.warn(
        "ICE_SERVERS_JSON has no usable ICE server (TURN needs username and credential); using automatic ICE configuration.",
      );
    } catch {
      console.warn(
        "Invalid ICE_SERVERS_JSON; using automatic ICE configuration.",
      );
    }
  }

  const turnUrls = String(process.env.TURN_URL || "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  const turnUser = String(process.env.TURN_USER || "").trim();
  const turnPassword = String(process.env.TURN_PASSWORD || "");

  if (turnUrls.length && turnUser && turnPassword)
    return cleanIceServers([
      ...fallbackIceServers,
      { urls: turnUrls, username: turnUser, credential: turnPassword },
    ]);

  if (turnUrls.length || turnUser || turnPassword)
    console.warn(
      "Incomplete TURN; set TURN_URL, TURN_USER and TURN_PASSWORD together. Falling back to Cloudflare/STUN.",
    );

  if (Date.now() >= cloudflareFailureUntil) {
    try {
      const cloudflare = await cloudflareTurn();
      if (cloudflare) {
        if (cloudflareWarned) {
          cloudflareWarned = false;
          console.info("Cloudflare TURN available again.");
        }
        return cloudflare;
      }
    } catch (cause) {
      // Failing here must not break the call: we move on to the other options.
      // A failure is remembered for a minute: retrying on every connection
      // would flood the log without fixing the network.
      cloudflareFailureUntil = Date.now() + CLOUDFLARE_RETRY_MS;
      if (!cloudflareWarned) {
        cloudflareWarned = true;
        console.warn(
          `Cloudflare TURN unavailable (${describeNetworkFailure(cause)}). Using fallback ICE; retrying in ${CLOUDFLARE_RETRY_MS / 1000}s.`,
        );
      }
    }
  }

  return optimizeIceServers(fallbackIceServers);
}

// The front-end lives in client/, next to this file: the server is the same
// for both the browser and the desktop app. VERTICE_CLIENT_DIR lets you
// point to another location on a host with a different layout.
const root = process.env.VERTICE_CLIENT_DIR
  ? join(resolve(process.env.VERTICE_CLIENT_DIR), sep)
  : fileURLToPath(new URL("../client/dist/", import.meta.url));
const defaultPort = Number(process.env.PORT || 8081);
const users = new Map();
const rooms = new Map();
const sockets = new Map();
// Set once the WebSocket server exists. Theme and home changes use it to tell
// clients that the admin saved something; clients without the feature are skipped.
let broadcastToClients = () => {};

const defaultRooms = [
  {
    code: "PATIO",
    name: "Pátio",
    description: "conversa leve, ideias soltas",
    icon: "⌁",
  },
  {
    code: "ESTUDIO",
    name: "Estúdio",
    description: "foco e criação",
    icon: "◒",
  },
  { code: "VARANDA", name: "Varanda", description: "fim de tarde", icon: "✳" },
];
// Without traffic, proxies and NATs drop the connection for inactivity (the
// nginx default is 60 s). In a quiet conversation this made the participant
// "leave and come back" on their own. The heartbeat keeps the channel alive
// and detects who actually died.
const pingInterval = Number(process.env.VERTICE_PING_MS || 25000);

// When signaling drops, the media connection between browsers stays
// alive. That is why the seat in the room is held for a while: if the person
// comes back within that time, nobody is notified of a departure and the call
// continues without flickering.
const resumeTime = Number(process.env.VERTICE_RETOMADA_MS || 20000);
const sessionList = new Map();

// Chat is a separate module (server/chat/). From here it sees only this port — not
// the room map — and the server calls it through three hooks: `chat:*` messages,
// `/chat/` routes and room removed. Without chat (failed to start), voice continues.
let chat = null;
let avatarStorage = null;
// Name and image this server presents before anyone signs in.
let serverIdentity = null;
// Stable cryptographic identity of this installation (key + signed public
// document). The URL is only a locator; this survives domain changes.
let hostIdentity = null;
// Official server registry of where the central account was linked.
let centralLinks = null;
// One-time authorization codes issued by the official provider. Kept in
// memory: they live for two minutes and are consumed immediately.
let centralAuthorize = null;
// Pending link/login requests on this community server (PKCE verifier + state).
let centralFlow = null;
// Persistent accounts and roles: they only exist in server mode (DATABASE_URL or
// VERTICE_AUTH=servidor). In local mode the module is not even instantiated.
let accounts = null;
// Rooms in the database (SQLite or Postgres). Without a database, they stay in memory only.
let roomsDb = null;
// Sidebar groups: server-wide, the same for everyone. `null` = the
// client builds the default (voice/text) from the rooms it can see.
let roomGroups = null;
// Interval between username changes. In server mode the accounts module
// enforces it; in local mode the same rule applies to in-memory accounts,
// so the number lives here too (`VERTICE_TROCAR_USUARIO_DIAS`).
let usernameChangeDays = 30;
/**
 * Exceptions that apply to the room: the group's, when it inherits, with the
 * room's own on top (the room always wins). Everything that decides access — list,
 * entry, chat, who sees the room — goes through here.
 */
function roomPermissions(room) {
  if (!room) return {};
  if (!room.herdaGrupo) return room.permissoes ?? {};
  return effectivePermissions(room, roomGroups);
}

/** Bot socket: what it can reach comes from the token, not from room exceptions. */
const isBot = (socket) => Boolean(socket?.conta?.bot);

/**
 * Clicking a bot button is capped per socket: the click becomes an event in the
 * bot program, and without this a client becomes a flood. The bucket lives on the socket itself —
 * it disappears with it, with no map to clean up.
 */
const CLICKS_PER_MINUTE = 30;
function canClickBot(socket) {
  const nowMs = Date.now();
  const bucket = socket.botClicks;
  if (!bucket || nowMs - bucket.since > 60_000) {
    socket.botClicks = { since: nowMs, used: 1 };
    return true;
  }
  if (bucket.used >= CLICKS_PER_MINUTE) return false;
  bucket.used += 1;
  return true;
}

/**
 * Buttons the bot put on its card right now (it announces them through the gateway). Stays
 * `undefined` when there are no buttons, so the payload of non-bots does not grow.
 */
function buttonsOf(socket) {
  if (!isBot(socket)) return undefined;
  const list = bots?.buttonsOf?.(socket.conta?.id) ?? [];
  return list.length ? list : undefined;
}

/**
 * Per-room rules (access/talk). In local mode there are no accounts or roles:
 * the usual behavior applies. Without a name on the socket the handshake has not
 * happened yet — the list goes out complete and is filtered again after login.
 */
function canInRoomFor(socket, key, code = socket?.roomCode) {
  if (!accounts || !socket?.name || !socket.conta) return true;
  if (!code) return false;
  const room = rooms.get(code);
  // The room creator is not locked out of their own room by mistake when closing @all.
  if (key === "acessar" && room?.owner && socket.conta.id === room.owner)
    return true;
  return canInRoom(socket.conta, roomPermissions(room), key);
}

/** Owner, Administrator, `gerenciar_salas`, or whoever created the room. */
function canManageRoom(socket, room) {
  if (!room || !socket?.name) return false;
  if (!accounts) {
    // Local mode has no roles: the account created in the app is the organizer
    // and manages the rooms, like it already manages the groups. A guest (no
    // in-memory account) manages nothing.
    return Boolean(socket.user?.id);
  }
  const profile = socket.conta;
  if (!profile) return false;
  if (profile.dono) return true;
  if ((profile.permissoes ?? []).includes("gerenciar_salas")) return true;
  if (canInRoomFor(socket, "gerenciar_sala", room.code)) return true;
  return Boolean(room.owner && room.owner === profile.id);
}

/** Who edits the room's permission screen: managers or an explicit room exception. */
function canManagePermissions(socket, room) {
  if (!room || !socket?.name) return false;
  if (canManageRoom(socket, room)) return true;
  // Local mode has no profiles or room exceptions: the room owner is the only manager.
  if (!accounts || !socket.conta) return false;
  return canInRoomFor(socket, "gerenciar_permissoes", room.code);
}

/** Deleting other people's messages: global moderation or the room exception. */
function canDeleteMessages(socket, code) {
  if (!accounts) return true;
  return (
    Boolean(accounts.can(socket, "moderar_chat")) ||
    canInRoomFor(socket, "apagar_mensagens", code)
  );
}

/** Pinning messages: global moderation or the room exception. */
function canPinMessages(socket, code) {
  if (!accounts) return true;
  return (
    Boolean(accounts.can(socket, "moderar_chat")) ||
    canInRoomFor(socket, "fixar_mensagens", code)
  );
}

/**
 * Avatar of whoever is on the socket. Server accounts keep it in the profile,
 * the in-memory account in `socket.user`, and guests directly on the socket.
 */
const avatarOf = (socket) =>
  socket?.conta?.avatar ?? socket?.user?.avatar ?? socket?.avatar ?? null;
const avatarMimeOf = (socket) =>
  socket?.conta?.avatarMime ??
  socket?.user?.avatarMime ??
  socket?.avatarMime ??
  null;

/**
 * Same rule as `canInRoomFor("acessar")`, but for another person's profile:
 * the list of who can see the channel asks about every account, not just the
 * current socket.
 */
function canSeeRoom(profile, room) {
  if (!accounts || !room || !profile) return true;
  if (room.owner && profile.id === room.owner) return true;
  return canInRoom(profile, roomPermissions(room), "acessar");
}

const roomsPort = {
  roomOf: (socket) => socket.roomCode ?? null,
  members: (code) =>
    [...(rooms.get(code)?.members.values() ?? [])].map(
      (member) => member.socket,
    ),
  send: (socket, message) => send(socket, message),
  socketByToken: (token) =>
    accounts
      ? accounts.socketByAccess(token)
      : ([...sockets.values()].find((socket) => socket.token === token) ??
        null),
  existingRooms: () => [...rooms.keys()],
  isRoomProtected: (code) => Boolean(rooms.get(code)?.senha),
  // Chat and effects ask here: room exceptions stay on the
  // server, and no module needs to know about roles.
  canAccess: (socket, code) => canInRoomFor(socket, "acessar", code),
  canChat: (socket, code) => canInRoomFor(socket, "conversar", code),
  canRead: (socket, code) => canInRoomFor(socket, "ler_historico", code),
  canAttach: (socket, code) => canInRoomFor(socket, "anexar_arquivos", code),
  canEmbed: (socket, code) => canInRoomFor(socket, "incorporar_links", code),
  canMentionAll: (socket, code) =>
    canInRoomFor(socket, "mencionar_todos", code),
  canUseBots: (socket, code) => canInRoomFor(socket, "usar_bots", code),
  canUseEffects: (socket, code) => canInRoomFor(socket, "usar_efeitos", code),
  canPin: (socket, code) => canInRoomFor(socket, "fixar_mensagens", code),
  canDelete: (socket, code) => canInRoomFor(socket, "apagar_mensagens", code),
};

// Voice as seen by bots (server/bots/gateway.js). The bot joins the room like
// any participant: the mesh remains peer-to-peer, and the server
// only relays signaling — it never touches the audio.
const voicePort = {
  /** Returns `{ nome, peers }` or `{ erro }`. */
  async join(socket, code) {
    const room = rooms.get(String(code ?? "").toUpperCase());
    if (!room) return { erro: "Sala não encontrada." };
    if (room.tipo === "texto") return { erro: "Esta sala é só de texto." };
    // No password check: the bot does not type a password, and what grants it
    // entry is the token (the panel's channel list), as for the Owner.
    if (!canInRoomFor(socket, "acessar", room.code))
      return { erro: "O bot não tem acesso a esta sala." };
    // The bot always publishes audio: there is no "muted" on its side.
    socket.presence = {
      muted: false,
      screenSharing: false,
      deafened: false,
      camera: false,
    };
    joinRoom(socket, room.code);
    return {
      nome: room.name,
      peers: [...room.members.values()]
        .filter((member) => member.socket !== socket)
        .map((member) => ({
          id: member.id,
          nome: member.name,
          bot: Boolean(member.socket?.bot),
        })),
    };
  },

  leave(socket) {
    if (socket.roomCode) leaveRoom(socket);
  },

  /**
   * The bot announces that it is streaming video (or stopped). It is the same path as
   * people's `presence` message: stores it on the socket, notifies the room
   * (`peer-updated`) and the sidebar (`rooms`). Without this announcement the client
   * receives the track and does **not** mount the panel — the rule is in
   * `client/src/lib/webrtc/stage.ts` (presence decides, the track only says whether
   * there is an image).
   */
  /**
   * Re-announces the room with the current values (the bot changed the card buttons).
   * `updateMember` is the same path as `presence`: sends `peer-updated`.
   */
  reannounce(socket) {
    if (!socket) return;
    updateMember(socket, { ...(socket.presence ?? {}), name: socket.name });
    announceRooms();
  },

  presence(socket, { screenSharing } = {}) {
    socket.presence = {
      ...(socket.presence ?? {}),
      screenSharing: Boolean(screenSharing),
    };
    updateMember(socket, { ...socket.presence, name: socket.name });
    announceRooms();
  },

  /**
   * Which **voice** room this person is in right now (null = outside). This lets the
   * bot answer "I'll play in the room you're in" without asking anything.
   *
   * Looks up by account (the same one that signs the message) and, for a guest, by
   * name. An account in two rooms at once (two tabs) returns the first —
   * the caller has no way to choose for them.
   */
  whereIs({ contaId: accountId = null, nome: name = null } = {}) {
    if (!accountId && !name) return null;
    for (const room of rooms.values()) {
      if (room.tipo === "texto") continue;
      for (const member of room.members.values()) {
        const sameAccount = accountId && member.contaId === accountId;
        const sameName = !accountId && !member.contaId && member.name === name;
        if (sameAccount || sameName)
          return { code: room.code, nome: room.name };
      }
    }
    return null;
  },

  /** Offer/answer/candidate straight to the peer, if they are in the same room. */
  sendTo(socket, to, signal) {
    const room = rooms.get(socket.roomCode ?? "");
    const target = room?.members.get(String(to));
    if (!target) return false;
    send(target.socket, { type: "signal", from: socket.id, signal });
    return true;
  },
};

// Global sound effects panel (server/effects/). Without it, the rest continues.
let effects = null;

async function startEffects({ dataDir } = {}) {
  if (effects) return;
  try {
    // With MinIO configured, the audio goes to the `efeitos/` section of the bucket
    // (chat uses `chat/`).
    const storage = process.env.VERTICE_CHAT_S3_ENDPOINT
      ? createS3Storage({
          endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
          bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
          user: process.env.VERTICE_CHAT_S3_USUARIO,
          password: process.env.VERTICE_CHAT_S3_SENHA,
          prefix: process.env.VERTICE_EFEITOS_S3_PREFIXO || "efeitos/",
        })
      : null;
    effects = await createEffects({
      storage,
      rooms: roomsPort,
      all: () => [...sockets.values()].filter((socket) => socket.name),
      dataDir: dataFolder(dataDir),
      databaseUrl: process.env.DATABASE_URL || undefined,
      // In local mode the old behavior (anyone can delete) continues.
      canRemove: (socket) =>
        accounts ? accounts.can(socket, "gerenciar_efeitos") : true,
      // Adding an effect is a role permission: in local mode, everyone can.
      canAdd: (socket) =>
        accounts ? accounts.can(socket, "adicionar_efeitos") : true,
      // Room exception: the soundboard follows the room where it will play.
      canPlay: (socket, code) => roomsPort.canUseEffects(socket, code),
    });
  } catch (cause) {
    console.error(
      "Effects unavailable; voice continues without them:",
      cause.message,
    );
  }
}

function readDays(raw) {
  const days = Number(raw);
  // Empty, zero or invalid: permanent.
  return Number.isFinite(days) && days > 0 ? days : null;
}

// Everything that happens becomes an event here; the admin panel reads from this
// log. Before `startLog` it only stores in memory; afterwards, also
// in the database (Postgres with DATABASE_URL, otherwise SQLite).
let log = createLog();
let themeStore = null;
let accountThemes = null;
let themeRoutes = null;
let homeStore = null;
let homeRoutes = null;
let appStore = null;
let appRoutes = null;
let appAudit = null;
let appUserStorage = null;
let developerStore = null;
let developerPanel = null;
let officialApps = null;
let releaseFeed = null;
let releaseRoutes = null;
let bans = createBans();
let panelPersistence = null;
let logPruning = null;
let consoleCaptured = false;

const dataFolder = (data) =>
  process.env.VERTICE_CHAT_DADOS || data || join(process.cwd(), "dados");

function createHomeStoreFor(folder) {
  return createHomeStore({
    folder: join(folder, "home"),
    storage: createHomeStorage({
      diskFolder: join(folder, "home", "assets"),
    }),
  });
}

async function startLog(data) {
  const folder = dataFolder(data);
  // Whatever the server already writes to console.* (warnings, errors) is captured too.
  if (!consoleCaptured) {
    consoleCaptured = true;
    log.captureConsole(console);
  }
  try {
    panelPersistence = await openPersistence({
      url: process.env.DATABASE_URL || undefined,
      file: join(folder, "admin.sqlite"),
    });
    await log.usePersistence(panelPersistence.logs);
    bans = createBans({ database: panelPersistence.db });
    await bans.load();
    // History that grows without end becomes a problem: keep the last N days.
    const days = Number(process.env.VERTICE_LOG_DIAS) || 30;
    const prune = () =>
      panelPersistence?.logs
        .prune(Date.now() - days * 86_400_000)
        .catch(() => {});
    await prune();
    logPruning = setInterval(prune, 60 * 60 * 1000);
    logPruning.unref();
    themeStore = createThemeStore({
      folder: join(folder, "themes"),
      storage: createThemeStorage({
        prefix: process.env.VERTICE_TEMAS_EVENTOS_S3_PREFIXO || "eventos/",
        diskFolder: join(folder, "themes", "assets"),
      }),
    });
    homeStore = createHomeStoreFor(folder);
  } catch (cause) {
    // Without a database, the panel still works: history in memory.
    log.error(
      "admin",
      `admin database unavailable; using disk and memory: ${cause.message}`,
    );
    panelPersistence = null;
    bans = createBans();
    await bans.load();
    themeStore = createThemeStore({
      folder: join(folder, "themes"),
      storage: createThemeStorage({
        prefix: process.env.VERTICE_TEMAS_EVENTOS_S3_PREFIXO || "eventos/",
        diskFolder: join(folder, "themes", "assets"),
      }),
    });
    homeStore = createHomeStoreFor(folder);
  }
}

async function startAccounts({ dataDir, config } = {}) {
  const resolved = config ?? accountsConfig(process.env);
  appUserStorage = null;
  // Applies in both modes: in local mode the rule is enforced right here.
  usernameChangeDays = resolved.usernameChangeDays;
  // Avatars are available in both modes. Published mode may use the same bucket
  // as chat; local mode keeps them in the app data folder, next to the rest.
  if (!avatarStorage) {
    const avatarFolder = dataFolder(dataDir);
    avatarStorage =
      resolved.mode === "servidor" && process.env.VERTICE_CHAT_S3_ENDPOINT
        ? createS3Storage({
            endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
            bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
            user: process.env.VERTICE_CHAT_S3_USUARIO,
            password: process.env.VERTICE_CHAT_S3_SENHA,
            prefix: process.env.VERTICE_AVATARES_S3_PREFIXO || "avatars/",
          })
        : createDiskStorage(join(avatarFolder, "avatars"));
  }
  if (accounts) return;
  if (resolved.mode !== "servidor") {
    await loadLocalUsers(dataFolder(dataDir));
    return;
  }
  // Failure here aborts startup: running without authentication in published mode
  // would be worse than not starting.
  accounts = await createAccounts({
    connections: {
      send: (socket, message) => send(socket, message),
      all: () => [...sockets.values()].filter((socket) => socket.name),
      onLogout: (socket) => leaveRoom(socket),
      // The display name changed: the room, the resume seat and the list of who
      // can see the channel hold the old name. This file is what knows how to fix all of
      // that, not the accounts module.
      onNameChange: (socket) => {
        for (const session of sessionList.values())
          if (session.id === socket.id) session.name = socket.name;
        const room = rooms.get(socket.roomCode);
        const member = room?.members.get(socket.id);
        if (member) {
          member.name = socket.name;
          // `peer-updated` with the current values notifies the whole call.
          updateMember(socket, {});
        }
        void announcePeople();
      },
      // After a role change, the room list is sent again so the tags
      // reflect the new hierarchy without waiting for the next presence update.
      announceRooms: () => announceRooms(),
      peerUpdated: (socket) => updateMember(socket, {}),
      // On login, only this socket needs the list: it is now filtered by the
      // room permissions of the profile that just entered.
      announceRoomsTo: (socket) => {
        send(socket, { type: "rooms", rooms: roomList(socket) });
        // The sidebar groups go along: each one receives the server's
        // layout and whether they have the right to edit it.
        sendGroups(socket);
        // The account just came online: whoever has the people list
        // open needs to see the green dot without waiting for the next join.
        void announcePeople();
      },
    },
    dataDir: dataFolder(dataDir),
    databaseUrl: process.env.DATABASE_URL || undefined,
    secret: resolved.secret,
    googleClientId: resolved.googleClientId,
    guests: resolved.guests,
    minPassword: resolved.minPassword,
    accessMinutes: resolved.accessMinutes,
    refreshDays: resolved.refreshDays,
    guestHours: resolved.guestHours,
    usernameChangeDays: resolved.usernameChangeDays,
    initialOwner: resolved.initialOwner,
    log: {
      info: (...args) => log.info(...args),
      warning: (...args) => log.warning(...args),
      error: (...args) => log.error(...args),
    },
  });
  appUserStorage = createAppStorage({ db: accounts.db });
  const themeFolder = dataFolder(dataDir);
  const themeStorage = createThemeStorage({
    prefix: process.env.VERTICE_TEMAS_CONTAS_S3_PREFIXO || "contas/",
    diskFolder: join(themeFolder, "themes-user"),
  });
  accountThemes = createAccountThemes({
    db: accounts.db,
    storage: themeStorage,
    maxThemes: Number(process.env.VERTICE_TEMAS_CONTA_MAX_TEMAS) || 10,
    maxBytes:
      (Number(process.env.VERTICE_TEMAS_CONTA_MAX_MB) || 50) * 1024 * 1024,
  });
  log.info(
    "contas",
    `server mode${process.env.DATABASE_URL ? " (DATABASE_URL)" : ""}: persistent accounts and active roles`,
  );
}

async function startChat({ dataDir } = {}) {
  if (chat) return;
  try {
    chat = await createChat({
      rooms: roomsPort,
      // The environment variable, when present, overrides the caller's default
      // (the desktop app passes its own data folder).
      dataDir: dataFolder(dataDir),
      databaseUrl: process.env.DATABASE_URL || undefined,
      days: readDays(process.env.VERTICE_CHAT_DIAS),
      maxMb: Number(process.env.VERTICE_CHAT_MAX_MB) || 100,
      // With an endpoint, files go to MinIO; without one, to the `dados` folder.
      s3: {
        endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
        bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
        user: process.env.VERTICE_CHAT_S3_USUARIO,
        password: process.env.VERTICE_CHAT_S3_SENHA,
        // One prefix per database: at startup, anything in the prefix that the database
        // does not know about is deleted as an orphan.
        prefix: process.env.VERTICE_CHAT_S3_PREFIXO || "chat/",
      },
      // Link previews (the server fetches the page, with protection against the internal
      // network). VERTICE_CHAT_PREVIAS=0 disables it.
      fetchPreview:
        process.env.VERTICE_CHAT_PREVIAS === "0"
          ? null
          : createPreviewFetcher(),
      // In local mode nobody has a role, and the old behavior (anyone can
      // pin, only the author deletes) continues. In server mode, only those with
      // permission.
      canModerate: (socket, code) => canDeleteMessages(socket, code),
      canPin: (socket, code) => canPinMessages(socket, code),
      // Room exceptions: the same answer entry uses, so chat and
      // call never disagree about who can do what.
      canAccess: (socket, code) => roomsPort.canAccess(socket, code),
      canChat: (socket, code) => roomsPort.canChat(socket, code),
      canRead: (socket, code) => roomsPort.canRead(socket, code),
      canAttach: (socket, code) => roomsPort.canAttach(socket, code),
      canEmbed: (socket, code) => roomsPort.canEmbed(socket, code),
      canMentionAll: (socket, code) => roomsPort.canMentionAll(socket, code),
      // Mention: chat delivers the text, and resolving account/presence happens here.
      mention: (data) => notifyMentions(data),
    });
  } catch (cause) {
    console.error(
      "Chat unavailable; voice continues without it:",
      cause.message,
    );
  }
}

// Bots (server/bots/): tokens generated in the panel, short session and, later, the
// gateway. Without the module, the rest of the server continues the same — only the
// `/api/bots` routes respond 503.
let bots = null;
// Visual room apps: ephemeral sessions in memory, one per voice room.
let apps = null;

async function startBots({ dataDir } = {}) {
  if (bots) return;
  const folder = dataFolder(dataDir);
  try {
    // Same secret as people's sessions: in SQLite it is generated under dados/, with
    // Postgres it is the required VERTICE_JWT_SEGREDO.
    const secret = await resolveSecret({
      secret: process.env.VERTICE_JWT_SEGREDO || null,
      dataDir: folder,
      databaseUrl: process.env.DATABASE_URL || undefined,
    });
    bots = await createBots({
      dataDir: folder,
      databaseUrl: process.env.DATABASE_URL || undefined,
      secret,
      accounts: accounts,
      chat,
      resolveRoom: (code) => {
        const room = rooms.get(code);
        return room
          ? { code: room.code, name: room.name, tipo: room.tipo }
          : null;
      },
      // The bot's voice is one more peer in the mesh: it joins the room like any
      // participant and signaling goes through the server.
      voice: voicePort,
      // Room access is checked on every event, not only on subscription: closing
      // the room (or removing the exception) takes effect immediately.
      canAccess: (socket, code) => roomsPort.canAccess(socket, code),
      // For the `*` wildcard: the module needs to know which channels exist (and be
      // notified when a new one is born).
      rooms: () =>
        [...rooms.values()].map((room) => ({
          code: room.code,
          name: room.name,
          tipo: room.tipo ?? "voz",
        })),
      iceServers: () => getIceServers(),
      onPresence: () => void announcePeople(),
      log: {
        info: (...args) => log.info(...args),
        warning: (...args) => log.warning(...args),
        error: (...args) => log.error(...args),
      },
    });
    log.info("bot", "bots module ready");
  } catch (cause) {
    console.error(
      "Bots unavailable; the rest continues without them:",
      cause.message,
    );
  }
}

/**
 * An empty temporary room disappears — and its chat along with it. The others stay in the list
 * even when empty, because they are now persistent.
 */
function removeIfEmpty(room) {
  if (!room || room.members.size > 0) return false;
  if (room.permanente || !room.temporaria) return false;
  return removeRoom(room);
}

/** Removes the room from memory, the database and its chat. */
function removeRoom(room) {
  if (!rooms.delete(room.code)) return false;
  apps?.onRoomRemoved(room.code);
  if (roomsDb) {
    void roomsDb
      .delete(room.code)
      .catch((error) =>
        console.error(`[rooms] could not delete ${room.code}:`, error.message),
      );
    void roomsDb
      .deleteNetwork(room.code)
      .catch((error) =>
        console.error(
          `[vpn] could not delete network for ${room.code}:`,
          error.message,
        ),
      );
  }
  chat?.onRoomRemoved(room.code);
  return true;
}

// Handshake. The protocol number goes up when a change breaks the conversation
// between the two ends; the version is only for human reading. Both come from
// shared/version.js, so client, server and desktop check the same number.
// In the repository the version is in the root package.json; in the hosting
// package only the server's own exists, next to this file. Reading only one
// of the two made the server crash at startup in production.
const VERSION = (() => {
  for (const path of ["../package.json", "./package.json"]) {
    try {
      const { version } = JSON.parse(
        readFileSync(new URL(path, import.meta.url), "utf8"),
      );
      // A package.json without a version (the minimum the Docker image writes) does not
      // work: move on to the next one instead of announcing "undefined".
      if (version) return version;
    } catch {
      /* try the next one */
    }
  }
  return "unknown";
})();

// The server accepts clients from this version onwards. It travels in the
// handshake so a current client can show the update screen before presenting
// itself; the validation below still protects against older clients that do
// not read the new field.
const MIN_CLIENT_VERSION = (() => {
  for (const path of ["../package.json", "./package.json"]) {
    try {
      const { minimumVersion } = JSON.parse(
        readFileSync(new URL(path, import.meta.url), "utf8"),
      );
      if (minimumVersion) return String(minimumVersion);
    } catch {
      /* try the next one */
    }
  }
  return "2.10.0";
})();

const MAX_ROOM_NAME = 40;

/** Name with accents and spaces, without control characters: it is what the person reads. */
function cleanRoomName(raw) {
  return String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, MAX_ROOM_NAME);
}

/** Code from a text: no accents, letters/numbers only, up to 8. */
function roomCode(raw) {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 8);
}

/**
 * The three usual rooms exist in every startup. With a database, they enter it on the
 * first time; without a database, they stay in memory only.
 */
function seedDefaultRooms({ persist = true } = {}) {
  for (const defaultValue of defaultRooms) {
    if (rooms.has(defaultValue.code)) continue;
    const room = {
      ...defaultValue,
      owner: null,
      senha: null,
      permissoes: {},
      tipo: "voz",
      permanente: true,
      temporaria: false,
      criadaEm: Date.now(),
    };
    room.network = createRoomNetwork(room);
    rooms.set(room.code, { ...room, members: new Map() });
    if (persist)
      void roomsDb
        ?.save(room)
        .catch((error) =>
          console.error(`[rooms] could not save ${room.code}:`, error.message),
        );
  }
}

/**
 * Loads the rooms from the database. Must run before chat: the chat's orphan cleanup
 * compares messages with `existingRooms()` and would delete the history of
 * a room that has not yet returned to memory.
 */
async function prepareVpnSecret(dataDir) {
  const fromEnv = process.env.VERTICE_VPN_SECRET;
  if (fromEnv) {
    setInternalSecret(fromEnv);
    return;
  }
  const folder = dataFolder(dataDir);
  const file = join(folder, "vpn.key");
  try {
    setInternalSecret(await readFile(file));
    return;
  } catch {
    /* first run: create it below */
  }
  try {
    await mkdir(folder, { recursive: true });
    const key = randomBytes(32);
    await writeFile(file, key, { mode: 0o600 });
    setInternalSecret(key);
  } catch (cause) {
    console.error(
      `[vpn] could not persist the internal key at ${file}: ${cause.message}. ` +
        "The key will be random on every start (check the data volume permissions).",
    );
  }
}

async function startRooms({ dataDir } = {}) {
  if (roomsDb) return;
  await prepareVpnSecret(dataDir);
  // Operators with more than one replica must see the same fingerprint;
  // different values mean different keys and disjoint relay rooms.
  log.info("vpn", `network key fingerprint ${networkFingerprint()}`);
  console.log(`[vpn] network key fingerprint ${networkFingerprint()}`);
  const subnet = meshSubnet() ?? "10.240.0.0/16";
  log.info("vpn", `mesh subnet ${subnet}`);
  console.log(`[vpn] mesh subnet ${subnet}`);
  // Local mode (desktop) stays in memory, as always: there are no accounts to
  // manage rooms afterwards, and persisting would only create a room impossible to delete.
  if (!accounts) {
    seedDefaultRooms({ persist: false });
    return;
  }
  try {
    roomsDb = await createRoomPersistence({
      databaseUrl: process.env.DATABASE_URL || undefined,
      dataDir: dataFolder(dataDir),
    });
    for (const room of await roomsDb.list()) {
      // A temporary room exists only while people are in it. If one was left in the database (server
      // crash with someone inside), at startup it is already empty: discard it — its
      // chat is cleaned by the chat's `limparOrfas`, which runs next.
      if (room.temporaria) {
        void roomsDb
          .delete(room.code)
          .catch((error) =>
            console.error(
              `[rooms] could not discard temporary room ${room.code}:`,
              error.message,
            ),
          );
        continue;
      }
      rooms.set(room.code, {
        ...room,
        // Defensive: the database may have been edited by hand.
        permissoes: cleanRoomPermissions(room.permissoes),
        members: new Map(),
      });
    }
    seedDefaultRooms();
    try {
      for (const network of await roomsDb.listNetworks()) {
        const room = rooms.get(network.roomCode);
        if (!room) {
          void roomsDb
            .deleteNetwork(network.roomCode)
            .catch((error) =>
              console.error(
                `[vpn] could not discard network ${network.roomCode}:`,
                error.message,
              ),
            );
          continue;
        }
        room.network = createRoomNetwork(room, {
          enabled: network.enabled,
          capacity: network.capacity,
          provider: network.provider,
        });
      }
    } catch (cause) {
      console.error("[vpn] could not read room networks:", cause.message);
    }
    // Rooms saved before the VPN feature (or without a network row) still need
    // a state object so enabling it later is a single write.
    for (const room of rooms.values())
      if (!room.network) room.network = createRoomNetwork(room);
    log.info("salas", `${rooms.size} room(s) loaded from the database`);
    try {
      roomGroups = readSavedLayout(await roomsDb.readGroups());
    } catch (cause) {
      console.error("[rooms] could not read the groups:", cause.message);
    }
  } catch (cause) {
    console.error(
      "Rooms without a database; continuing in memory only:",
      cause.message,
    );
    roomsDb = null;
    seedDefaultRooms({ persist: false });
  }
}

// Every field that comes from the client goes through here: a numeric `message.code`
// used to crash the whole process in `String.replace`.
function text(value, max = 64) {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

function currentAppCatalog() {
  return appStore
    ? buildAppCatalog(appStore)
    : { version: 1, revision: 0, apps: [] };
}

function appCatalogMessage() {
  return { type: "app:catalog", ...currentAppCatalog() };
}

function broadcastAppCatalog() {
  if (!appStore) return;
  const message = appCatalogMessage();
  for (const socket of sockets.values()) {
    if (socket.presented) send(socket, message);
  }
}

function send(socket, message) {
  if (socket.readyState !== 1) return;
  try {
    socket.send(JSON.stringify(message));
  } catch (error) {
    // The socket may close between the check and the send. Without this try, the error
    // bubbles up through the heartbeat timer and takes down the whole server — then
    // everyone really does drop at once.
    console.error("Send failed:", error.message);
  }
}

// The room password is never stored as plain text: if someone reads memory or a
// process dump, a usable password still does not come out of here.
function protectPassword(password) {
  const salt = randomBytes(16);
  return { sal: salt, key: scryptSync(password, salt, 32) };
}

function passwordMatches(protection, attempt) {
  if (!protection) return true;
  const key = scryptSync(String(attempt ?? ""), protection.sal, 32);
  return timingSafeEqual(key, protection.key);
}

function roomList(socket = null) {
  // Without a name there is no identity and no permission can be resolved. An
  // empty list here is what keeps hidden rooms from leaking during the handshake;
  // the filtered list goes out again right after login.
  if (!socket?.name) return [];
  // Only rooms the person can access appear: a guest sees what @all allows,
  // and someone with a role also sees the rooms released to them.
  return [...rooms.values()]
    .filter((room) => canInRoomFor(socket, "acessar", room.code))
    .map((room) => {
      const {
        code,
        name,
        description,
        icon,
        members,
        senha: password,
        tipo: kind,
      } = room;
      return {
        code,
        roomName: name,
        description,
        icon,
        kind: kind === "texto" ? "text" : "voice",
        count: members.size,
        vpn: publicNetwork(room),
        // Only the fact that there is a password is public; the password itself never leaves the server.
        protected: Boolean(password),
        // The chat composer and the permissions button are drawn with this.
        canChat: canInRoomFor(socket, "conversar", code),
        canAttach: canInRoomFor(socket, "anexar_arquivos", code),
        canReadHistory: canInRoomFor(socket, "ler_historico", code),
        canSpeak: canInRoomFor(socket, "falar", code),
        canCamera: canInRoomFor(socket, "ligar_camera", code),
        canShareScreen: canInRoomFor(socket, "compartilhar_tela", code),
        canUseEffects: canInRoomFor(socket, "usar_efeitos", code),
        canUseApps: canInRoomFor(socket, "usar_apps", code),
        canDeleteMessages: canDeleteMessages(socket, code),
        canPin: canPinMessages(socket, code),
        manage: canManageRoom(socket, room),
        canManageNetwork:
          canManageRoom(socket, room) ||
          canInRoomFor(socket, "gerenciar_rede", room.code),
        // Who is in the room, for the sidebar — except in password-protected rooms:
        // there only the count is public, as it always was.
        participants: password
          ? []
          : [...members.values()].map((member) => {
              const {
                id,
                name,
                account,
                muted,
                screenSharing,
                deafened,
                camera,
                contaId: accountId,
                socket,
              } = member;
              return {
                id,
                userName: socket?.conta?.usuario ?? socket?.name ?? "",
                displayName:
                  name || socket?.conta?.usuario || socket?.name || "",
                account: Boolean(account),
                muted: Boolean(muted),
                screenSharing: Boolean(screenSharing),
                deafened: Boolean(deafened),
                camera: Boolean(camera),
                role: wireRole(accounts?.mainRoleOf(accountId)) ?? null,
                roles: (accounts?.rolesOf?.(accountId) ?? [])
                  .map(wireRole)
                  .filter(Boolean),
                owner: Boolean(accounts?.mainRoleOf(accountId)?.dono),
                avatar: avatarOf(socket),
                avatarMime: avatarMimeOf(socket),
                status: wireStatus(socket?.status),
                accountId,
                serverMuted: Boolean(socket?.serverMuted),
                serverDeafened: Boolean(socket?.serverDeafened),
                vpn: Boolean(member.onVpn),
                vpnIp: member.vpnIp ?? null,
              };
            }),
      };
    });
}

// Permanently removes whoever did not come back in time.
function closeSession(token) {
  const session = sessionList.get(token);
  if (!session) return;
  sessionList.delete(token);
  clearTimeout(session.timer);
  const room = rooms.get(session.roomCode);
  if (!room || !room.members.has(session.id)) return;
  room.members.delete(session.id);
  apps?.onMemberRemoved(room, session.id);
  broadcast(room, { type: "peer-left", id: session.id });
  if (room.network?.enabled)
    broadcast(room, {
      type: "room:network:state",
      code: room.code,
      ...publicNetwork(room),
    });
  removeIfEmpty(room);
  announceRooms();
}

function announceRooms() {
  // Each identified socket receives the list it can see — including `podeConversar`,
  // which changes immediately when someone edits the room permissions. Sockets
  // still at the login screen get nothing: the list is sent right after auth.
  for (const client of sockets.values()) {
    if (!client.name) continue;
    send(client, { type: "rooms", rooms: roomList(client) });
  }
  // Who joined, left or had a permission change also changes the list of who can see
  // the channel. With no panel open, this queries nothing.
  void announcePeople();
}

function leaveRoom(socket, { announce = true } = {}) {
  if (!socket.roomCode) return;
  const room = rooms.get(socket.roomCode);
  socket.roomCode = null;
  if (!room) return;
  room.members.delete(socket.id);
  apps?.onMemberRemoved(room, socket.id);
  socket.onVpn = false;
  log.info("sala", `${socket.name} left ${room.code}`, {
    sala: room.code,
    id: socket.id,
  });
  broadcast(room, { type: "peer-left", id: socket.id });
  if (room.network?.enabled)
    broadcast(room, {
      type: "room:network:state",
      code: room.code,
      ...publicNetwork(room),
    });
  // A user-created room that is now empty: it disappears from the list instead of accumulating.
  removeIfEmpty(room);
  if (announce) announceRooms();
}

function broadcast(room, message, exceptId = null) {
  for (const member of room.members.values())
    if (member.id !== exceptId) send(member.socket, message);
}

const wireRole = (role) =>
  role && {
    id: role.id,
    name: role.nome,
    color: role.cor,
    position: role.position ?? role.posicao ?? 0,
    permissions: role.permissoes ?? role.permissions ?? [],
    system: Boolean(role.sistema ?? role.system),
    ...(role.dono || role.owner ? { owner: true } : {}),
  };

const wireProfile = (profile) =>
  profile && {
    id: profile.id ?? null,
    userName: profile.usuario,
    displayName: profile.exibicao,
    avatar: profile.avatar ?? null,
    avatarMime: profile.avatarMime ?? null,
    email: profile.email ?? null,
    language: profile.idioma ?? null,
    owner: Boolean(profile.dono),
    guest: Boolean(profile.convidado),
    hasPassword: Boolean(profile.comSenha),
    ...(profile.troca
      ? {
          usernameChange: {
            days: profile.troca.dias,
            nextChangeAt: profile.troca.proximaEm,
            daysLeft: profile.troca.faltamDias,
          },
        }
      : {}),
    roles: (profile.cargos ?? []).map(wireRole).filter(Boolean),
    permissions: profile.permissoes ?? [],
    central: profile.central ?? null,
  };

const wireMember = (member) => ({
  accountId: member.contaId,
  userName: member.usuario,
  displayName: member.exibicao ?? member.usuario,
  email: member.email ?? null,
  owner: Boolean(member.dono),
  avatar: member.avatar ?? null,
  avatarMime: member.avatarMime ?? null,
  roles: (member.cargos ?? []).map(wireRole).filter(Boolean),
});

const wireCatalog = ROOM_PERMISSIONS.map((item) => ({
  key: item.chave,
  label: item.rotulo,
  description: item.descricao,
  category: item.categoria,
}));

const WIRE_STATUS = {
  disponivel: "online",
  ausente: "away",
  ocupado: "busy",
  invisivel: "invisible",
};
const wireStatus = (status) => WIRE_STATUS[status] ?? status ?? "online";

/** One member as the stage and the room list see it. */
function peerPublic(member) {
  const socket = member?.socket;
  const contaId = member?.contaId ?? socket?.conta?.id ?? null;
  const role = accounts?.mainRoleOf(contaId) ?? null;
  return {
    id: member.id,
    userName: socket?.conta?.usuario ?? socket?.name ?? "",
    displayName: member.name || socket?.conta?.usuario || socket?.name || "",
    accountId: contaId,
    account: Boolean(member.account),
    muted: Boolean(member.muted),
    screenSharing: Boolean(member.screenSharing),
    deafened: Boolean(member.deafened),
    camera: Boolean(member.camera),
    owner: Boolean(role?.dono),
    role: wireRole(role) ?? null,
    roles: (accounts?.rolesOf?.(contaId) ?? []).map(wireRole).filter(Boolean),
    avatar: avatarOf(socket),
    avatarMime: avatarMimeOf(socket),
    status: wireStatus(socket?.status),
    bot: Boolean(socket?.bot),
    buttons: buttonsOf(socket),
    serverMuted: Boolean(socket?.serverMuted),
    serverDeafened: Boolean(socket?.serverDeafened),
    vpn: Boolean(member?.onVpn),
    vpnIp: member?.vpnIp ?? null,
  };
}

function roomSnapshot(room, socket) {
  return [...room.members.values()]
    .filter((member) => member.id !== socket.id)
    .map(peerPublic);
}

function sendNetworkCredentials(socket, room) {
  if (!accounts) return;
  if (!room?.network?.enabled || !socket || isBot(socket)) return;
  if (!room.members.has(socket.id)) return;
  if (!canInRoomFor(socket, "usar_rede", room.code)) return;
  const credentials = networkCredentials(room);
  if (credentials)
    send(socket, { type: "room:network:credentials", ...credentials });
}

function broadcastRoomNetwork(room) {
  if (!room?.network) return;
  broadcast(room, {
    type: "room:network:state",
    code: room.code,
    ...publicNetwork(room),
  });
}

function setRoomNetwork(socket, message) {
  if (!accounts)
    return send(socket, {
      type: "error",
      message:
        "A LAN virtual só está disponível em um servidor em modo deploy.",
    });
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, {
      type: "room:error",
      message: "Sala não encontrada.",
    });
  if (
    !canManageRoom(socket, room) &&
    !canInRoomFor(socket, "gerenciar_rede", room.code)
  )
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Você não pode gerenciar a LAN virtual desta sala.",
    });
  if (room.tipo === "texto")
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Só salas de voz podem ter LAN virtual.",
    });

  const enabled = Boolean(message.enabled);
  const capacity = normalizeCapacity(
    message.capacity,
    room.network?.capacity ?? VPN_DEFAULT_CAPACITY,
  );
  if (enabled) {
    const connected = countConnected(room);
    if (capacity < connected)
      return send(socket, {
        type: "room:error",
        code: room.code,
        network: true,
        message: `O limite não pode ser menor que as ${connected} pessoas conectadas à VPN.`,
      });
  }

  if (!room.network) room.network = createRoomNetwork(room);
  // Keeping the same internal key across disable/enable avoids an old Nuuvia
  // relay room still holding the previous token. The network changes when the
  // room is deleted; a manual rotation can be added later with a new network id.
  room.network.enabled = enabled;
  room.network.capacity = capacity;

  if (roomsDb)
    void roomsDb
      .saveNetwork(networkForDatabase(room))
      .catch((error) =>
        console.error(
          `[vpn] could not save network for ${room.code}:`,
          error.message,
        ),
      );

  log.info(
    "sala",
    `${socket.name} ${enabled ? "enabled" : "disabled"} virtual LAN in ${room.code} (limit ${capacity})`,
    { sala: room.code },
  );

  // Turning the network off drops everyone from the tunnel; the renderer
  // disconnects its agent when it sees the inactive state. The room itself
  // stays exactly as it was.
  if (!enabled) {
    for (const member of room.members.values()) {
      if (!member.onVpn && !member.vpnIp) continue;
      member.onVpn = false;
      member.vpnIp = null;
      broadcast(room, { type: "peer-updated", peer: peerPublic(member) });
    }
  }

  // Enabling does not connect anyone automatically: each member clicks the
  // VPN button, and only then receives the credentials.
  broadcastRoomNetwork(room);
  announceRooms();
}

function joinRoomNetwork(socket, message) {
  const room = rooms.get(socket.roomCode);
  if (!room) return;
  if (message.code && text(message.code, 8).toUpperCase() !== room.code) return;
  if (!room.network?.enabled) {
    send(socket, {
      type: "room:network:state",
      code: room.code,
      ...publicNetwork(room),
    });
    return;
  }
  if (!canInRoomFor(socket, "usar_rede", room.code))
    return send(socket, {
      type: "room:error",
      code: room.code,
      network: true,
      message: "Você não pode usar a LAN virtual desta sala.",
    });
  const member = room.members.get(socket.id);
  if (!member) return;
  if (!hasVpnSpace(room, member))
    return send(socket, {
      type: "room:error",
      code: room.code,
      network: true,
      message: `A VPN desta sala está cheia (${countConnected(room)}/${room.network.capacity}).`,
    });
  sendNetworkCredentials(socket, room);
}

function updateNetworkConnection(socket, message) {
  if (!accounts) return;
  const room = rooms.get(socket.roomCode);
  const member = room?.members.get(socket.id);
  if (!member) return;
  const connected = Boolean(message.connected);

  // Two people may race for the last slot: the report is the authoritative
  // point, even though the credentials were handed out after a capacity check.
  if (connected && !member.onVpn && !hasVpnSpace(room, member)) {
    const had = member.onVpn || Boolean(member.vpnIp);
    member.onVpn = false;
    member.vpnIp = null;
    socket.onVpn = false;
    send(socket, {
      type: "room:error",
      code: room.code,
      network: true,
      message: `A VPN desta sala está cheia (${countConnected(room)}/${room.network.capacity}).`,
    });
    if (had) {
      broadcastRoomNetwork(room);
      announceRooms();
    }
    return;
  }

  const ip = String(message.ip ?? "")
    .trim()
    .slice(0, 45);
  const newIp = connected && /^10\.240\.\d{1,3}\.\d{1,3}$/.test(ip) ? ip : null;
  // A client reports its state on every `sala:rede:estado` it receives, so
  // rebroadcasting an unchanged state created a feedback loop that flooded
  // the room (and `announceRooms` sent the whole room list to every socket).
  // Only broadcast when something actually changed.
  const changed =
    Boolean(member.onVpn) !== connected || (member.vpnIp ?? null) !== newIp;
  member.onVpn = connected;
  member.vpnIp = newIp;
  socket.onVpn = connected;
  if (!changed) return;
  broadcast(room, { type: "peer-updated", peer: peerPublic(member) });
  broadcastRoomNetwork(room);
  announceRooms();
}

function createRoom(socket, chatMessage = {}) {
  const name =
    cleanRoomName(chatMessage.roomName ?? chatMessage.name) || "Nova sala";
  const typedCode = roomCode(chatMessage.code);
  const providedCode = Boolean(typedCode);

  let code = typedCode || roomCode(name);
  if (!code) code = randomBytes(3).toString("hex").toUpperCase();

  if (rooms.has(code)) {
    if (providedCode)
      return send(socket, {
        type: "error",
        message: "Esse código de sala já está em uso.",
      });
    // The name generated a code that is already taken: draw a free one instead of refusing.
    code = randomBytes(3).toString("hex").toUpperCase();
    if (rooms.has(code))
      return send(socket, {
        type: "error",
        message: "Não consegui reservar um código agora; tente de novo.",
      });
  }

  const cleanValue = String(chatMessage.password ?? "");
  if (cleanValue && cleanValue.length < 4)
    return send(socket, {
      type: "error",
      message: "A senha da sala precisa de 4 caracteres ou mais.",
    });

  const kind =
    chatMessage.kind === "texto" || chatMessage.kind === "text"
      ? "texto"
      : "voz";
  // A local (desktop) server has no accounts: there is nobody to enforce the
  // room limit, so VPN requests are ignored instead of becoming a half-working
  // tunnel. Deployed servers report `vpn: true` and the client shows the option.
  const wantsVpn =
    Boolean(accounts) && kind === "voz" && Boolean(chatMessage.vpn?.enabled);
  const vpnCapacity = normalizeCapacity(
    chatMessage.vpn?.capacity,
    VPN_DEFAULT_CAPACITY,
  );
  // A text room is a channel: nobody "joins" it, so there is no temporary room.
  // It stays until deleted — which is why a guest (who cannot delete) cannot create one.
  if (kind === "texto" && accounts && !socket.conta?.id)
    return send(socket, {
      type: "error",
      message: "Entre com uma conta para criar uma sala de texto.",
    });
  // A guest (no account) has no way to manage the voice room afterwards: it
  // starts temporary so it does not become a room nobody can delete. An account
  // — including the in-memory account of local mode — can choose permanent.
  const hasAccount = Boolean(socket.conta?.id || socket.user?.id);
  const temporary =
    kind === "texto" ? false : Boolean(chatMessage.temporary) || !hasAccount;
  const room = {
    code,
    name: name,
    description:
      (kind === "texto"
        ? "sala de texto"
        : cleanValue
          ? "sala com senha"
          : "sala privada por convite") + (temporary ? " · temporária" : ""),
    icon: kind === "texto" ? "✎" : cleanValue ? "🔒" : "✦",
    tipo: kind,
    // In server mode the room owner is the account; in local mode, the in-memory user.
    owner: socket.conta?.id ?? socket.user?.id ?? null,
    senha: cleanValue ? protectPassword(cleanValue) : null,
    // A room starts open: @all exceptions, roles and accounts come later.
    permissoes: {},
    permanente: false,
    temporaria: temporary,
    criadaEm: Date.now(),
  };
  room.network = createRoomNetwork(room, {
    enabled: wantsVpn,
    capacity: vpnCapacity,
  });

  rooms.set(code, { ...room, members: new Map() });
  if (roomsDb) {
    void roomsDb
      .save(room)
      .catch((error) =>
        console.error(`[rooms] could not save ${code}:`, error.message),
      );
    if (room.network.enabled)
      void roomsDb
        .saveNetwork(networkForDatabase(room))
        .catch((error) =>
          console.error(
            `[vpn] could not save network for ${code}:`,
            error.message,
          ),
        );
  }

  log.info(
    "sala",
    `${socket.name} created ${code} (“${name}”)${cleanValue ? " with a password" : ""}${temporary ? ", temporary" : ""}`,
    { sala: code },
  );
  send(socket, {
    type: "room-created",
    code,
    roomName: name,
    kind: kind === "texto" ? "text" : "voice",
    protected: Boolean(cleanValue),
    temporary,
    vpn: publicNetwork(room),
  });
  // The creator already has the room at hand: for voice, they join it; for text,
  // they open the channel (without a password: the creator already proved they know it).
  if (kind === "texto") {
    // A bot with "all text channels" starts listening to the new room.
    bots?.onRoomCreated?.(code, "texto");
    // There is no `joinRoom` to notify everyone: the list goes out from here.
    announceRooms();
    return openTextRoom(socket, { code }, { passwordChecked: true });
  }
  joinRoom(socket, code, cleanValue);
}

function joinRoom(socket, code, password, moved = false) {
  const normalizedCode = text(code, 8).toUpperCase();
  const room = rooms.get(normalizedCode);
  if (!room)
    return send(socket, {
      type: "error",
      message: "Sala não encontrada. Confira o código.",
    });
  // A text room is not a call: it is opened for reading and writing, without becoming
  // a member — and without taking the person out of the voice room they are already in.
  if (room.tipo === "texto")
    return send(socket, {
      type: "error",
      message: "Esta sala é só de texto: abra para ler e escrever.",
    });
  // A bot does not type a password: the token is the authorization, so it enters directly (the
  // Owner still has to type it; the bot cannot).
  if (room.senha && !isBot(socket) && !passwordMatches(room.senha, password)) {
    // A dedicated type, not a generic error: this is how the client knows
    // to ask for the password instead of just showing a warning.
    const wrong =
      password !== undefined && password !== null && password !== "";
    if (wrong)
      log.warning(
        "sala",
        `wrong password in room ${room.code}: ${socket.name}`,
        { sala: room.code, ip: socket.ip },
      );
    return send(socket, {
      type: "password-required",
      code: room.code,
      wrongAttempt: wrong,
    });
  }
  // An @all/role/account exception can close the room — including for a guest,
  // who is only reached by the @all line.
  if (!canInRoomFor(socket, "acessar", room.code)) {
    log.warning("sala", `access denied to room ${room.code}: ${socket.name}`, {
      sala: room.code,
      ip: socket.ip,
    });
    return send(socket, {
      type: "access-denied",
      code: room.code,
      message: "Você não tem acesso a esta sala.",
    });
  }
  if (!canInRoomFor(socket, "conectar", room.code))
    return send(socket, {
      type: "access-denied",
      code: room.code,
      message: "Você não pode entrar nesta chamada.",
    });
  leaveRoom(socket, { announce: false });
  socket.roomCode = normalizedCode;
  // Joined a room: the chat they were reading from outside is no longer the writing
  // target. The new room's chat is requested by the client right after.
  chat?.onJoin(socket);
  log.info("sala", `${socket.name} joined ${normalizedCode}`, {
    sala: normalizedCode,
    id: socket.id,
    pessoas: room.members.size + 1,
  });
  // Whoever switches rooms with the microphone open stays open to the new
  // colleagues; previously the server forced `muted: true` and everyone saw them muted.
  const presence = socket.presence || {
    muted: true,
    screenSharing: false,
    deafened: false,
    camera: false,
  };
  // The room can deny speaking, camera or screen; the state we announce is already the
  // effective one, so peers and the stage follow the permission, not the local toggle.
  const effectivePresence = {
    muted: presence.muted || !canInRoomFor(socket, "falar", room.code),
    screenSharing:
      Boolean(presence.screenSharing) &&
      canInRoomFor(socket, "compartilhar_tela", room.code),
    deafened: Boolean(presence.deafened) || Boolean(socket.serverDeafened),
    camera:
      Boolean(presence.camera) &&
      canInRoomFor(socket, "ligar_camera", room.code),
  };
  socket.presence = effectivePresence;
  room.members.set(socket.id, {
    id: socket.id,
    socket,
    name: socket.name,
    account: Boolean(socket.user),
    contaId: socket.conta?.id ?? null,
    muted: effectivePresence.muted,
    screenSharing: effectivePresence.screenSharing,
    deafened: effectivePresence.deafened,
    camera: Boolean(effectivePresence.camera),
    status: socket.status ?? "disponivel",
  });
  send(socket, {
    type: "room-joined",
    ...(moved ? { moved: true } : {}),
    room: {
      code: room.code,
      roomName: room.name,
      description: room.description,
      icon: room.icon,
      kind: room.tipo === "texto" ? "text" : "voice",
      protected: Boolean(room.senha),
      vpn: publicNetwork(room),
      canChat: canInRoomFor(socket, "conversar", room.code),
      canAttach: canInRoomFor(socket, "anexar_arquivos", room.code),
      canReadHistory: canInRoomFor(socket, "ler_historico", room.code),
      canSpeak: canInRoomFor(socket, "falar", room.code),
      canCamera: canInRoomFor(socket, "ligar_camera", room.code),
      canShareScreen: canInRoomFor(socket, "compartilhar_tela", room.code),
      canUseEffects: canInRoomFor(socket, "usar_efeitos", room.code),
      canUseApps: canInRoomFor(socket, "usar_apps", room.code),
      canDeleteMessages: canDeleteMessages(socket, room.code),
      canPin: canPinMessages(socket, room.code),
      manage: canManageRoom(socket, room),
      canManageNetwork:
        canManageRoom(socket, room) ||
        canInRoomFor(socket, "gerenciar_rede", room.code),
    },
    peers: roomSnapshot(room, socket),
  });
  apps?.onRoomJoined(socket, room);
  broadcast(
    room,
    {
      type: "peer-joined",
      peer: peerPublic(room.members.get(socket.id)),
    },
    socket.id,
  );
  announceRooms();
}

function updateMember(socket, values) {
  const room = rooms.get(socket.roomCode);
  const member = room?.members.get(socket.id);
  if (!member) return;
  Object.assign(member, values);
  broadcast(
    room,
    {
      type: "peer-updated",
      peer: peerPublic(member),
    },
    socket.id,
  );
}

// ---- who can see the channel --------------------------------------------------

/**
 * All the people who can see this channel and whether they are online now.
 *
 * In server mode these are the accounts (same `acessar` exceptions, with the Owner and the
 * room created by someone taking precedence) plus connected guests, who
 * only appear where @all allows. In local mode there are no roles: in-memory accounts
 * and guests count. `online` means having a socket open right now.
 */
/** Online socket for an account (or a guest name), for server-wide moderation state. */
function onlineSocketOf(accountId, name = null) {
  for (const client of sockets.values()) {
    if (
      accountId &&
      (client.conta?.id === accountId || client.user?.id === accountId)
    )
      return client;
    if (!accountId && name && client.name === name) return client;
  }
  return null;
}

function botPerson(bot) {
  return {
    contaId: bot.id,
    usuario: bot.usuario,
    exibicao: bot.exibicao,
    bot: true,
    avatar: bot.avatar ?? null,
    avatarMime: bot.avatarMime ?? null,
    online: Boolean(bots?.gateway?.isConnected(bot.id)),
  };
}

async function roomPeople(room) {
  const people = [];
  const online = new Set();
  const statusByAccount = new Map();
  for (const client of sockets.values()) {
    if (client.conta?.id) {
      online.add(client.conta.id);
      statusByAccount.set(client.conta.id, wireStatus(client.status));
    }
    if (client.user?.id) {
      online.add(client.user.id);
      statusByAccount.set(client.user.id, wireStatus(client.status));
    }
  }
  const note = (person) => {
    const repeated = people.some(
      (p) =>
        p.usuario === person.usuario &&
        Boolean(p.visitante) === Boolean(person.visitante),
    );
    if (!repeated) people.push(person);
  };

  // Bots that can see this channel (panel: `canaisTexto`/`canaisVoz`), online
  // when their gateway is connected. They do not go through role or account checks.
  for (const bot of (await bots?.activeBots()) ?? []) {
    const canSee =
      Boolean(botChannel(bot, room.code)) || canJoinVoice(bot, room.code);
    if (!canSee) continue;
    note(botPerson(bot));
  }

  if (accounts) {
    for (const {
      contaId: accountId,
      usuario: username,
      exibicao: displayName,
      dono: owner,
      cargo: role,
      perfil: profile,
    } of await accounts.profilesByAccount()) {
      if (!canSeeRoom(profile, room)) continue;
      const view = onlineSocketOf(accountId);
      note({
        contaId: accountId,
        usuario: username,
        exibicao: displayName,
        dono: owner,
        cargo: role,
        cargos: profile?.cargos ?? [],
        avatar: avatarOf(view),
        avatarMime: avatarMimeOf(view),
        online: online.has(accountId),
        status: online.has(accountId)
          ? (statusByAccount.get(accountId) ?? "online")
          : null,
        serverMuted: Boolean(view?.serverMuted),
        serverDeafened: Boolean(view?.serverDeafened),
      });
    }
    for (const client of sockets.values()) {
      if (!client.name || client.conta?.id || client.user?.id) continue;
      if (!canInRoomFor(client, "acessar", room.code)) continue;
      note({
        usuario: client.name,
        visitante: true,
        online: true,
        status: wireStatus(client.status),
        serverMuted: Boolean(client.serverMuted),
        serverDeafened: Boolean(client.serverDeafened),
        avatar: avatarOf(client),
        avatarMime: avatarMimeOf(client),
      });
    }
  } else {
    for (const user of users.values()) {
      const view = onlineSocketOf(user.id);
      note({
        contaId: user.id,
        usuario: user.username,
        // In local mode the nick lives in the in-memory registration; the login remains
        // `username`.
        exibicao: user.exibicao ?? user.username,
        online: online.has(user.id),
        status: online.has(user.id)
          ? (statusByAccount.get(user.id) ?? "online")
          : null,
        serverMuted: Boolean(view?.serverMuted),
        serverDeafened: Boolean(view?.serverDeafened),
        avatar: avatarOf(view),
        avatarMime: avatarMimeOf(view),
      });
    }
    for (const client of sockets.values()) {
      if (!client.name || client.user?.id) continue;
      note({
        usuario: client.name,
        visitante: true,
        online: true,
        status: wireStatus(client.status),
        serverMuted: Boolean(client.serverMuted),
        serverDeafened: Boolean(client.serverDeafened),
        avatar: avatarOf(client),
        avatarMime: avatarMimeOf(client),
      });
    }
  }

  // Online people first: the list is for seeing who you can talk to.
  // Invisible is still connected, but appears in the offline group.
  return people
    .sort(
      (a, b) =>
        Number(visibleOnline(b)) - Number(visibleOnline(a)) ||
        visibleName(a).localeCompare(visibleName(b), "pt-BR"),
    )
    .map(publicPerson);
}

/**
 * Everyone in the server (accounts and connected guests), with presence. Used by
 * the initial screen, where there is no channel to scope the list to.
 */
async function serverPeople() {
  const people = [];
  const online = new Set();
  const statusByAccount = new Map();
  for (const client of sockets.values()) {
    if (client.conta?.id) {
      online.add(client.conta.id);
      statusByAccount.set(client.conta.id, wireStatus(client.status));
    }
    if (client.user?.id) {
      online.add(client.user.id);
      statusByAccount.set(client.user.id, wireStatus(client.status));
    }
  }

  const push = (person) => {
    if (
      people.some(
        (current) =>
          current.usuario === person.usuario &&
          Boolean(current.visitante) === Boolean(person.visitante),
      )
    )
      return;
    people.push(person);
  };

  for (const bot of (await bots?.activeBots()) ?? []) push(botPerson(bot));

  if (accounts) {
    for (const {
      contaId,
      usuario,
      exibicao,
      dono,
      cargo,
    } of await accounts.profilesByAccount()) {
      const view = onlineSocketOf(contaId);
      push({
        contaId,
        usuario,
        exibicao,
        dono,
        cargo,
        cargos: accounts?.rolesOf?.(contaId) ?? [],
        avatar: avatarOf(view),
        avatarMime: avatarMimeOf(view),
        online: online.has(contaId),
        status: online.has(contaId)
          ? (statusByAccount.get(contaId) ?? "online")
          : null,
        serverMuted: Boolean(view?.serverMuted),
        serverDeafened: Boolean(view?.serverDeafened),
      });
    }
  } else {
    for (const user of users.values()) {
      const view = onlineSocketOf(user.id);
      push({
        contaId: user.id,
        usuario: user.username,
        exibicao: user.exibicao ?? user.username,
        online: online.has(user.id),
        status: online.has(user.id)
          ? (statusByAccount.get(user.id) ?? "online")
          : null,
        serverMuted: Boolean(view?.serverMuted),
        serverDeafened: Boolean(view?.serverDeafened),
        avatar: avatarOf(view),
        avatarMime: avatarMimeOf(view),
      });
    }
  }

  for (const client of sockets.values()) {
    if (!client.name || client.conta?.id || client.user?.id) continue;
    push({
      usuario: client.name,
      visitante: true,
      online: true,
      status: wireStatus(client.status),
      serverMuted: Boolean(client.serverMuted),
      serverDeafened: Boolean(client.serverDeafened),
      avatar: avatarOf(client),
      avatarMime: avatarMimeOf(client),
    });
  }

  return people
    .sort(
      (a, b) =>
        Number(visibleOnline(b)) - Number(visibleOnline(a)) ||
        visibleName(a).localeCompare(visibleName(b), "pt-BR"),
    )
    .map(publicPerson);
}

const visibleOnline = (person) =>
  person.online && wireStatus(person.status) !== "invisible";
const visibleName = (person) => person.exibicao ?? person.usuario;

/** Domain person → the canonical English person the client sees. */
function publicPerson(person) {
  return {
    accountId: person.contaId ?? null,
    userName: person.usuario ?? "",
    displayName: person.exibicao ?? person.usuario ?? "",
    owner: Boolean(person.dono),
    role: wireRole(person.cargo),
    roles: (person.cargos ?? []).map(wireRole).filter(Boolean),
    guest: Boolean(person.visitante),
    bot: Boolean(person.bot),
    online: Boolean(person.online),
    status: person.status ? wireStatus(person.status) : null,
    avatar: person.avatar ?? null,
    avatarMime: person.avatarMime ?? null,
    serverMuted: Boolean(person.serverMuted),
    serverDeafened: Boolean(person.serverDeafened),
  };
}

async function sendServerPeople(socket) {
  socket.receivesServerPeople = true;
  try {
    send(socket, {
      type: "room:people",
      code: "",
      people: await serverPeople(),
    });
  } catch (cause) {
    console.error("[room] server people:", cause);
    send(socket, {
      type: "room:people",
      code: "",
      people: [],
      error: "Não consegui listar as pessoas do servidor.",
    });
  }
}

/**
 * Answers who can see the room. Only those who can see it may ask — and the request
 * also subscribes to the next changes (joined, left, went offline), which arrive
 * through the same `sala:pessoas` without the client needing to ask again.
 */
async function sendPeople(socket, message) {
  const code = text(message.code, 8).toUpperCase();
  const room = rooms.get(code);
  if (!room || !canInRoomFor(socket, "acessar", room.code))
    return send(socket, {
      type: "room:people",
      code,
      people: [],
      error: "Você não enxerga esta sala.",
    });
  socket.peopleRooms ??= new Set();
  socket.peopleRooms.add(room.code);
  try {
    send(socket, {
      type: "room:people",
      code: room.code,
      people: await roomPeople(room),
    });
  } catch (cause) {
    console.error("[room] people:", cause);
    send(socket, {
      type: "room:people",
      code: room.code,
      people: [],
      error: "Não consegui listar quem vê esta sala.",
    });
  }
}

/**
 * Resends the list to whoever has it open. With nobody watching, it queries
 * nothing: presence and room joins do not cost database calls for nothing.
 */
let peopleAnnouncement = 0;
async function announcePeople() {
  // The queries below are asynchronous; two announcements started close to each
  // other could finish out of order and the older one would overwrite the newer
  // status on the client. Only the last one sends.
  const version = ++peopleAnnouncement;
  const byRoom = new Map();
  for (const client of sockets.values()) {
    for (const watched of client.peopleRooms ?? []) {
      const list = byRoom.get(watched) ?? [];
      list.push(client);
      byRoom.set(watched, list);
    }
  }
  for (const [roomCode, clientList] of byRoom) {
    const room = rooms.get(roomCode);
    let people = [];
    if (room) {
      try {
        people = await roomPeople(room);
      } catch (cause) {
        // A transient failure must not blank the names and dots on the client:
        // keep the last list and wait for the next announcement.
        console.error("[room] people:", cause);
        continue;
      }
    }
    if (version !== peopleAnnouncement) return;
    for (const client of clientList)
      send(client, { type: "room:people", code: roomCode, people });
  }

  const serverClients = [...sockets.values()].filter(
    (client) => client.receivesServerPeople,
  );
  if (serverClients.length) {
    let people;
    try {
      people = await serverPeople();
    } catch (cause) {
      console.error("[room] server people:", cause);
      return;
    }
    if (version !== peopleAnnouncement) return;
    for (const client of serverClients)
      send(client, { type: "room:people", code: "", people });
  }
}

// ---- in-memory account identity --------------------------------------

const LOCAL_USERS_FILE = "contas-locais.json";
let localUsersFile = null;
let localUsersWriting = Promise.resolve();

const localPasswordHash = (password) => {
  const sal = randomBytes(16);
  return { senhaSal: sal, senhaChave: scryptSync(String(password), sal, 64) };
};

function localPasswordMatches(user, attempt) {
  if (user?.senhaSal && user?.senhaChave) {
    const key = scryptSync(
      String(attempt ?? ""),
      user.senhaSal,
      user.senhaChave.length,
    );
    return (
      key.length === user.senhaChave.length &&
      timingSafeEqual(key, user.senhaChave)
    );
  }
  // Accounts created before persistence (or still in memory) kept the password
  // in the object; they are migrated on the next successful login.
  return user?.password === attempt;
}

function localUserToDisk(user) {
  return {
    id: user.id,
    username: user.username,
    senhaSal: user.senhaSal?.toString("base64") ?? null,
    senhaChave: user.senhaChave?.toString("base64") ?? null,
    exibicao: user.exibicao ?? null,
    avatar: user.avatar ?? null,
    avatarMime: user.avatarMime ?? null,
    usuarioTrocadoEm: user.usuarioTrocadoEm ?? null,
    criadaEm: user.criadaEm ?? Date.now(),
    idioma: user.idioma ?? null,
    central: user.central ?? null,
  };
}

function localUserFromDisk(item) {
  if (!item || typeof item !== "object") return null;
  const username = String(item.username ?? "")
    .trim()
    .toLowerCase();
  const id = String(item.id ?? "");
  if (!username || !id) return null;
  return {
    id,
    username,
    senhaSal:
      typeof item.senhaSal === "string"
        ? Buffer.from(item.senhaSal, "base64")
        : null,
    senhaChave:
      typeof item.senhaChave === "string"
        ? Buffer.from(item.senhaChave, "base64")
        : null,
    exibicao: typeof item.exibicao === "string" ? item.exibicao : null,
    avatar: typeof item.avatar === "string" ? item.avatar : null,
    avatarMime: typeof item.avatarMime === "string" ? item.avatarMime : null,
    usuarioTrocadoEm: Number(item.usuarioTrocadoEm) || null,
    criadaEm: Number(item.criadaEm) || Date.now(),
    idioma: typeof item.idioma === "string" ? item.idioma : null,
    central:
      item.central && typeof item.central === "object"
        ? {
            provider: String(item.central.provider ?? "").slice(0, 120),
            subject: String(item.central.subject ?? "").slice(0, 200),
            username: String(item.central.username ?? "").slice(0, 64),
            displayName: String(item.central.displayName ?? "").slice(0, 80),
            linkedAt: Number(item.central.linkedAt) || null,
          }
        : null,
  };
}

/** Loads the local accounts before the server accepts connections. */
async function loadLocalUsers(folder) {
  localUsersFile = join(folder, LOCAL_USERS_FILE);
  let raw;
  try {
    raw = await readFile(localUsersFile, "utf8");
  } catch (cause) {
    if (cause?.code !== "ENOENT")
      console.error("[conta] could not read local users:", cause.message);
    return;
  }
  try {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed?.users;
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const user = localUserFromDisk(item);
      if (user) users.set(user.username, user);
    }
    log.info("conta", `${users.size} local account(s) loaded`);
  } catch (cause) {
    console.error("[conta] local users file is invalid:", cause.message);
  }
}

/** Writes the whole local account list, atomically and without plain passwords. */
function saveLocalUsers() {
  if (!localUsersFile) return Promise.resolve();
  const body = `${JSON.stringify(
    { version: 1, users: [...users.values()].map(localUserToDisk) },
    null,
    2,
  )}\n`;
  localUsersWriting = localUsersWriting
    .then(async () => {
      await mkdir(dirname(localUsersFile), { recursive: true });
      const temporary = `${localUsersFile}.${process.pid}.tmp`;
      await writeFile(temporary, body, { mode: 0o600 });
      await rename(temporary, localUsersFile);
    })
    .catch((cause) =>
      console.error("[conta] could not save local users:", cause.message),
    );
  return localUsersWriting;
}

/**
 * In local mode there is no JWT or roles: the account is an object in `users`. Even so,
 * it responds in the same profile format as server mode — the Account tab
 * is a single one, and the nick must mean the same thing in both modes.
 */
const localAccountVisibleName = (user) =>
  user?.exibicao || user?.username || "";

function localAccountChange(user) {
  const nextAt = nextUsernameChange(
    { usuario_trocado_em: user?.usuarioTrocadoEm, criada_em: user?.criadaEm },
    { days: usernameChangeDays, now: Date.now() },
  );
  return {
    dias: usernameChangeDays,
    proximaEm: nextAt,
    faltamDias: daysUntil(nextAt, Date.now()),
  };
}

function localProfile(user, hostMachine = false) {
  return {
    id: user.id,
    usuario: user.username,
    exibicao: localAccountVisibleName(user),
    avatar: user.avatar ?? null,
    avatarMime: user.avatarMime ?? null,
    idioma: user.idioma ?? null,
    dono: Boolean(hostMachine),
    convidado: false,
    comSenha: true,
    cargos: [],
    permissoes: [],
    central: user.central ?? null,
    troca: localAccountChange(user),
  };
}

/** Guest profile: no account, but it can carry the image chosen for the session. */
function guestProfileOf(socket) {
  return {
    id: null,
    usuario: socket.name ?? "",
    exibicao: socket.name ?? "",
    avatar: avatarOf(socket),
    avatarMime: avatarMimeOf(socket),
    dono: Boolean(socket.hostMachine),
    convidado: true,
    comSenha: false,
    cargos: [],
    permissoes: [],
  };
}

/**
 * Profile to send on resume: a server account carries its own; a local account
 * comes from the in-memory user; a guest comes from the session (with its image).
 */
function sessionProfileOf(socket) {
  if (socket.conta?.id) return socket.conta;
  if (socket.user) return localProfile(socket.user, socket.hostMachine);
  if (socket.conta)
    return {
      ...socket.conta,
      avatar: avatarOf(socket),
      avatarMime: avatarMimeOf(socket),
    };
  return socket.name ? guestProfileOf(socket) : null;
}

/**
 * The image changed: the profile of every socket of this account is resent, the
 * room members update and the room list goes out again with the new avatar.
 */
async function applyLocalAvatar(user) {
  // Save first: the client only sees the new profile after it is on disk.
  await saveLocalUsers();
  for (const client of sockets.values()) {
    if (client.user !== user) continue;
    send(client, {
      type: "account:profile",
      profile: wireProfile(localProfile(user, client.hostMachine)),
    });
    if (client.roomCode) updateMember(client, {});
  }
  announceRooms();
}

/**
 * The nick changed: every socket of this account starts signing with the new name. Room,
 * resume seat and list of who can see store names, so they are fixed
 * here — the same work `aoTrocarNome` does in server mode.
 */
async function applyLocalName(user) {
  // Save first: the client only sees the new name after it is on disk.
  await saveLocalUsers();
  const name = localAccountVisibleName(user);
  for (const client of sockets.values()) {
    if (client.user !== user) continue;
    const previous = client.name;
    client.name = name;
    for (const session of sessionList.values())
      if (session.id === client.id) session.name = name;
    if (previous !== name) {
      const room = rooms.get(client.roomCode);
      const member = room?.members.get(client.id);
      if (member) {
        member.name = name;
        updateMember(client, {});
      }
    }
    send(client, {
      type: "account:profile",
      profile: wireProfile(localProfile(user, client.hostMachine)),
    });
  }
  announceRooms();
  void announcePeople();
}

/** Keeps the room member in sync when a socket switches account/guest. */
function syncMemberIdentity(socket) {
  const room = rooms.get(socket.roomCode);
  const member = room?.members.get(socket.id);
  if (!member) return;
  // An auth transition may momentarily have no name; clearing the member here caused
  // every later presence update to announce "participante".
  if (!socket.name) return;
  member.name = socket.name;
  member.account = Boolean(socket.user);
  member.contaId = socket.conta?.id ?? socket.user?.id ?? null;
  updateMember(socket, {});
  announceRooms();
}

/** Account tab error in local mode, in the same format as server mode. */
const identityError = (socket, origin, message, code = "validacao") =>
  send(socket, { type: "account:error", message, errorCode: code, origin });

// ---- mentions ---------------------------------------------------------------

/** Same rule as the client: `@nome` as a whole word, case-insensitive. */
function mentionsInText(text, name) {
  if (!text || !name) return false;
  const target = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w@])@${target}(?![\\w.-])`, "i").test(text);
}

/**
 * Notifies whoever was mentioned — **wherever the person is**. The normal message
 * notification only applies to the room you are in (or the open chat); a mention
 * crosses that: another call, no room, just the app open. What it
 * requires is being connected and **seeing** the channel where the message was written
 * — notifying someone who cannot read the room would mean notifying about something the person cannot open.
 *
 * Matching is by `@login` (what autocomplete inserts) and also by the display
 * name, for those who type the name by hand.
 */
async function notifyMentions({
  id,
  room: roomCode,
  text,
  author,
  authorAccount,
}) {
  const room = rooms.get(roomCode);
  if (!room) return;
  // @todos is a broadcast inside the room; the send already checked the author's permission.
  const everyone = /(^|[^\w@])@todos\b/i.test(String(text ?? ""));
  for (const client of sockets.values()) {
    if (client.bot) continue;
    // Server mode has a profile; in local mode the account is the in-memory record.
    const account = client.conta ?? null;
    const local = accounts ? null : (client.user ?? null);
    const accountId = account?.id ?? local?.id ?? null;
    // A guest has no @login, but still has a name; otherwise a mention of a
    // guest in another room would be silently ignored.
    const user = account?.usuario ?? local?.username ?? null;
    const displayName =
      account?.exibicao ?? local?.exibicao ?? user ?? client.name;
    if (accountId ? accountId === authorAccount : displayName === author)
      continue;
    if (
      !everyone &&
      !mentionsInText(text, user) &&
      !mentionsInText(text, displayName)
    )
      continue;
    // Accounts obey the room ACL. Guests only see public rooms; protected rooms
    // are not in their list, so they cannot be mentioned from one.
    if (accounts && accountId && !canSeeRoom(account, room)) continue;
    if (!accountId && room.senha) continue;
    send(client, {
      type: "chat:mention",
      id,
      from: author,
      room: { code: room.code, name: room.name },
      messageText: text,
    });
    log.info("chat", `mention notified: ${client.name}`, {
      sala: room.code,
      para: client.name,
    });
  }
}

// ---- sidebar groups -----------------------------------------------

/**
 * Who organizes the groups: Owner and Administrator. In local mode there are no roles —
 * the account created in the app (register/login) counts, not the guest. A guest
 * never edits the server layout.
 */
/** Move Members: Owner, Administrator or an explicit role permission. */
function canMoveMembers(socket) {
  if (!socket?.name) return false;
  if (!accounts) return Boolean(socket.user);
  const profile = socket.conta;
  return Boolean(
    profile?.dono ||
    (profile?.permissoes ?? []).includes("administrador") ||
    (profile?.permissoes ?? []).includes("mover_membros"),
  );
}

function canEditGroups(socket) {
  if (!socket?.name) return false;
  if (!accounts) return Boolean(socket.user);
  const profile = socket.conta;
  if (!profile?.id) return false;
  return Boolean(
    profile.dono || (profile.permissoes ?? []).includes("administrador"),
  );
}

/**
 * Moves a person to another voice room. The target client receives a fresh
 * `room-joined` and dismantles the old WebRTC peers itself.
 */
async function moveMember(socket, message) {
  const targetId = text(message.to, 64);
  // Bots live as virtual sockets (member id `bot:<id>`), outside the real socket map.
  let target = sockets.get(targetId) ?? null;
  if (!target) target = bots?.socketOf?.(targetId) ?? null;
  if (!target || !target.roomCode)
    return send(socket, {
      type: "room:error",
      message: "Participante não está em uma chamada.",
    });
  // Everyone can move themselves; moving another person needs the role permission.
  if (target !== socket && !canMoveMembers(socket))
    return send(socket, {
      type: "room:error",
      message: "Você não tem permissão para mover membros.",
    });
  const bot = Boolean(target.bot || target.conta?.bot);
  const code = text(message.room, 8).toUpperCase();
  const destination = rooms.get(code);
  if (!destination || destination.tipo === "texto")
    return send(socket, {
      type: "room:error",
      message: "Sala de voz de destino não encontrada.",
    });
  if (target.roomCode === code) return;
  if (destination.senha && !bot)
    return send(socket, {
      type: "room:error",
      message: "A sala de destino tem senha; não é possível mover para ela.",
    });
  if (
    !canInRoomFor(target, "acessar", code) ||
    !canInRoomFor(target, "conectar", code)
  )
    return send(socket, {
      type: "room:error",
      message: "A pessoa não pode entrar na sala de destino.",
    });
  const name = target.name;
  if (bot) {
    // The bot's own program receives `voice.joined` and dismantles the old peers.
    const result = await bots?.moveVoice?.(target.id, code);
    if (!result?.ok)
      return send(socket, {
        type: "room:error",
        message: result?.erro || "Não consegui mover o bot.",
      });
  } else {
    joinRoom(target, code, undefined, true);
  }
  send(socket, {
    type: "member:moved",
    id: target.id,
    room: code,
    name,
  });
  log.info("sala", `${socket.name} moved ${name} to ${code}`, {
    from: socket.roomCode,
    to: code,
    bot,
  });
}

// ---- moderation -----------------------------------------------------------

/**
 * Server mute/deafen lives in memory and follows the account (or the guest name) across
 * reconnects. It is not a punishment stored in the database like the IP ban.
 */
const moderationState = new Map();
const moderationKey = (client) => {
  const id = client?.conta?.id ?? client?.user?.id ?? null;
  return id ? `conta:${id}` : `nome:${client?.name ?? ""}`;
};
const MODERATION_PERMISSION = {
  banir: "banir_membros",
  mutar: "silenciar_membros",
  ensurdecer: "ensurdecer_membros",
};

function syncModeration(socket) {
  const state = moderationState.get(moderationKey(socket));
  socket.serverMuted = Boolean(state?.muted);
  socket.serverDeafened = Boolean(state?.deafened);
}

/** A tag ban follows the login/name, regardless of the IP. */
async function rejectBannedTag(socket, extraTag = null) {
  for (const tag of [extraTag, socket?.conta?.usuario, socket?.name]) {
    if (!tag) continue;
    const ban = await bans.activeTag(tag);
    if (!ban) continue;
    log.warning("moderacao", `tag ban refused: ${tag}`, {
      ip: socket.ip,
      motivo: ban.motivo,
    });
    send(socket, {
      type: "auth-error",
      message: "Esta tag está banida deste servidor.",
    });
    send(socket, {
      type: "banido",
      motivo: ban.motivo,
      expiraEm: ban.expiraEm,
    });
    try {
      socket.close(4003, "banido");
    } catch {
      /* already closed */
    }
    return true;
  }
  return false;
}

function canModerateMembers(socket, action) {
  if (!socket?.name) return false;
  const key = MODERATION_PERMISSION[action];
  if (!key) return false;
  if (!accounts) return Boolean(socket.user?.id);
  return Boolean(accounts.can(socket, key));
}

function canModerateTarget(actor, target) {
  if (!actor?.name || !target?.name || actor === target) return false;
  if (target.bot || target.conta?.bot) return false;
  if (!accounts) return true;
  if (!target.conta) return false;
  // The Owner is never below anyone; a non-owner cannot touch the Owner.
  if (target.conta.dono) return false;
  if (actor.conta?.dono) return true;
  return profilePosition(actor.conta) > profilePosition(target.conta);
}

function moderationTarget(targetInfo) {
  const id = text(targetInfo?.id, 64);
  if (id && sockets.has(id)) return sockets.get(id);
  const accountId = text(targetInfo?.contaId, 64);
  const name = text(targetInfo?.nome, 64);
  for (const client of sockets.values()) {
    if (client.bot) continue;
    if (
      accountId &&
      (client.conta?.id === accountId || client.user?.id === accountId)
    )
      return client;
    if (!accountId && name && client.name === name) return client;
  }
  return null;
}

const moderationActionEn = (action) =>
  ({ banir: "ban", mutar: "mute", ensurdecer: "deafen" })[action] ?? action;
const moderationActionPt = (action) =>
  ({ ban: "banir", mute: "mutar", deafen: "ensurdecer" })[action] ?? action;

const moderateError = (socket, action, message) =>
  send(socket, {
    type: "moderation:result",
    action: moderationActionEn(action),
    ok: false,
    error: message,
  });

async function moderateUser(socket, message) {
  const action = moderationActionPt(String(message.action ?? "").toLowerCase());
  if (!MODERATION_PERMISSION[action])
    return moderateError(socket, action, "Ação de moderação desconhecida.");
  if (!canModerateMembers(socket, action))
    return moderateError(
      socket,
      action,
      "Você não tem permissão para moderar membros.",
    );
  const rawTarget = message.target ?? {};
  const targetInfo = {
    id: rawTarget.id,
    contaId: rawTarget.accountId,
    nome: rawTarget.name,
    tag: rawTarget.tag,
  };
  const byTag = action === "banir" && message.targetType === "tag";
  const target = moderationTarget(targetInfo);
  if (!target && !byTag)
    return moderateError(socket, action, "Esse usuário não está online.");
  if (target && !canModerateTarget(socket, target))
    return moderateError(
      socket,
      action,
      "Você não pode moderar alguém no seu nível ou acima.",
    );

  if (action === "banir") {
    // Online target: the tag comes from the account/name itself. Offline target: the
    // tag (and optionally account id) comes from the menu, because a tag ban is exactly
    // what should still work when the person is not connected.
    let tag = target?.conta?.usuario ?? target?.name ?? null;
    let accountId = target?.conta?.id ?? target?.user?.id ?? null;
    let name = target?.name ?? null;
    let offlineProfile = null;
    if (!target) {
      const askedTag =
        normalizeTag(targetInfo.tag) ?? normalizeTag(targetInfo.name);
      const askedId = text(targetInfo.contaId, 64) || null;
      if (accounts && askedId) {
        const found = (await accounts.profilesByAccount()).find(
          (entry) => entry.contaId === askedId,
        );
        offlineProfile = found?.perfil ?? null;
        if (offlineProfile) {
          tag = offlineProfile.usuario ?? tag;
          accountId = offlineProfile.id ?? askedId;
          name = offlineProfile.exibicao ?? offlineProfile.usuario ?? askedTag;
        }
      }
      tag = normalizeTag(tag ?? askedTag ?? targetInfo.name);
      accountId = accountId ?? askedId;
      name = name ?? tag;
      if (!tag)
        return moderateError(
          socket,
          action,
          "Não consegui descobrir a tag da pessoa.",
        );
      if (accounts && offlineProfile) {
        if (offlineProfile.dono)
          return moderateError(socket, action, "O Dono não pode ser banido.");
        if (
          !socket.conta?.dono &&
          profilePosition(socket.conta) <= profilePosition(offlineProfile)
        )
          return moderateError(
            socket,
            action,
            "Você não pode moderar alguém no seu nível ou acima.",
          );
      }
    }
    if (!byTag && (!target?.ip || target.ip === "?"))
      return moderateError(
        socket,
        action,
        "Não consegui descobrir o IP da pessoa.",
      );
    if (byTag && !tag)
      return moderateError(
        socket,
        action,
        "Não consegui descobrir a tag da pessoa.",
      );
    const reason = text(message.reason, 200) || `Banido por ${socket.name}`;
    try {
      await bans.set({
        ...(byTag ? { tag } : { ip: target.ip }),
        motivo: reason,
        tipo: "ban",
        criadoPor: socket.name,
      });
    } catch (error) {
      return moderateError(socket, action, error.message);
    }
    if (target) moderationState.delete(moderationKey(target));
    let removedMessages = 0;
    try {
      removedMessages =
        (await chat?.purgeAuthor({
          accountId: accountId,
          name: name,
        })) ?? 0;
    } catch (error) {
      console.error("[moderacao] failed to delete messages:", error.message);
    }
    let removedEffects = 0;
    try {
      removedEffects = (await effects?.removeByAuthor?.(name)) ?? 0;
    } catch (error) {
      console.error("[moderacao] failed to delete effects:", error.message);
    }

    log.warning(
      "moderacao",
      `${socket.name} banned ${name} by ${byTag ? `tag ${tag}` : `IP ${target.ip}`}`,
      {
        ip: target?.ip ?? null,
        tag: byTag ? tag : null,
        accountId,
        removedMessages,
        removedEffects,
        reason,
      },
    );

    send(socket, {
      type: "moderation:result",
      action: moderationActionEn(action),
      ok: true,
      target: name,
      value: true,
      targetType: byTag ? "tag" : "ip",
      removed: removedMessages,
      effects: removedEffects,
    });

    // IP ban takes every socket from that IP; tag ban takes every socket of that login
    // (or guest name), wherever it connected from. The moderator's own socket is spared
    // so the result can still be shown if both share a NAT.
    const sameTag = (client) =>
      String(client.conta?.usuario ?? "").toLowerCase() ===
        String(tag ?? "").toLowerCase() ||
      String(client.name ?? "").toLowerCase() ===
        String(tag ?? "").toLowerCase();
    const targets = [...sockets.values()].filter(
      (client) =>
        client !== socket &&
        (byTag
          ? sameTag(client) ||
            (accountId &&
              (client.conta?.id === accountId || client.user?.id === accountId))
          : client.ip === target.ip ||
            (accountId &&
              (client.conta?.id === accountId ||
                client.user?.id === accountId))),
    );
    for (const client of targets) {
      send(client, { type: "banido", motivo: reason, expiraEm: null });
      if (client.roomCode) leaveRoom(client, { announce: false });
      try {
        client.close(4003, "banido");
      } catch {
        /* already closed */
      }
    }
    announceRooms();
    return;
  }

  // Mute/deafen toggles. `valor` omitted means "apply".
  const value = message.value === undefined ? true : Boolean(message.value);
  if (action === "mutar") {
    target.serverMuted = value;
    target.presence = {
      ...(target.presence ?? {}),
      muted: value,
    };
  } else {
    target.serverDeafened = value;
    target.presence = {
      ...(target.presence ?? {}),
      deafened: value,
    };
  }
  const key = moderationKey(target);
  const next = {
    muted: action === "mutar" ? value : Boolean(target.serverMuted),
    deafened: action === "ensurdecer" ? value : Boolean(target.serverDeafened),
  };
  if (next.muted || next.deafened) moderationState.set(key, next);
  else moderationState.delete(key);

  if (target.roomCode)
    updateMember(target, {
      ...(target.presence ?? {}),
      name: target.name,
    });
  void announcePeople();
  send(target, {
    type: "moderation:state",
    muted: Boolean(target.serverMuted),
    deafened: Boolean(target.serverDeafened),
  });
  send(socket, {
    type: "moderation:result",
    action: moderationActionEn(action),
    ok: true,
    target: target.name,
    value,
  });
  log.info(
    "moderacao",
    `${socket.name} ${action === "mutar" ? "muted" : "deafened"} ${target.name}: ${value}`,
  );
}

function wireLayout(layout) {
  if (!layout) return null;
  return {
    groups: (layout.grupos ?? []).map((group) => ({
      id: group.id,
      groupName: group.nome,
      rooms: group.salas ?? [],
      ...(group.permissoes ? { permissions: group.permissoes } : {}),
    })),
    loose: layout.soltas ?? [],
  };
}

function internalLayout(layout) {
  if (!layout) return null;
  return {
    grupos: (layout.groups ?? []).map((group) => ({
      id: group.id,
      nome: group.groupName,
      salas: group.rooms ?? [],
      ...(group.permissions ? { permissoes: group.permissions } : {}),
    })),
    soltas: layout.loose ?? [],
  };
}

function sendGroups(socket) {
  if (!socket?.name) return;
  const canEdit = canEditGroups(socket);
  // Each group's exceptions only matter to whoever organizes them — the rest of the
  // server does not need to know who was blocked from where.
  const layout =
    roomGroups && !canEdit
      ? {
          grupos: roomGroups.grupos.map(
            ({ permissoes: permissions, ...rest }) => rest,
          ),
          soltas: roomGroups.soltas,
        }
      : roomGroups;
  send(socket, { type: "room:groups", layout: wireLayout(layout), canEdit });
}

/** New layout for everyone — each with their own `podeEditar`. */
function announceGroups() {
  for (const client of sockets.values()) sendGroups(client);
}

/**
 * Saves the layout (Owner/Administrator only). The client sends the whole layout,
 * because it is the one holding the list; the server cleans, stores and distributes it.
 */
function setGroups(socket, message) {
  if (!canEditGroups(socket))
    return send(socket, {
      type: "room:error",
      message: "Só o Dono ou um Administrador organiza os grupos de salas.",
    });
  // Each group's permissions come along; if an older client does not send them,
  // the ones already stored remain valid.
  roomGroups = cleanLayout(internalLayout(message.layout), roomGroups?.grupos);
  saveLayoutToDatabase();
  log.info("sala", `${socket.name} organized the room groups`);
  announceGroups();
}

function saveLayoutToDatabase() {
  if (!roomsDb) return;
  void roomsDb
    .saveGroups(JSON.stringify(roomGroups))
    .catch((error) =>
      console.error("[rooms] could not save the groups:", error.message),
    );
}

// ---- group permissions ---------------------------------------------------

function findGroup(groupId) {
  const id = text(groupId, 32);
  if (!id) return null;
  return roomGroups?.grupos.find((group) => group.id === id) ?? null;
}

/** Group with (or without) exceptions — with none, the key does not even appear. */
function withPermissions(group, permissions) {
  const { permissoes: previousList, ...rest } = group;
  return Object.keys(permissions).length > 0
    ? { ...rest, permissoes: permissions }
    : rest;
}

/**
 * The group's exceptions and who can be a target (roles and accounts). Groups are an
 * Owner/Administrator matter: reading uses the same check as writing.
 */
async function sendGroupPermissions(socket, message) {
  if (!canEditGroups(socket))
    return send(socket, {
      type: "room:error",
      message: "Só o Dono ou um Administrador mexe nas permissões dos grupos.",
    });
  const group = findGroup(message?.groupId);
  if (!group)
    return send(socket, {
      type: "room:error",
      message: "Grupo não encontrado.",
    });
  try {
    const [roleList, memberList] = await Promise.all([
      accounts?.publicRoles?.() ?? [],
      accounts?.publicMembers?.() ?? [],
    ]);
    send(socket, {
      type: "room:group:permissions",
      groupId: group.id,
      name: group.nome,
      permissions: group.permissoes ?? {},
      catalog: wireCatalog,
      roles: roleList.map(wireRole).filter(Boolean),
      members: memberList.map(wireMember),
    });
  } catch (cause) {
    console.error("[room] group permissions:", cause);
    send(socket, {
      type: "room:error",
      message: "Não consegui ler as permissões deste grupo.",
    });
  }
}

/**
 * Sets (allow/deny) or removes (null = inherit) a group exception. Rooms that
 * inherit change access immediately: the list is recalculated and whoever
 * lost access leaves.
 */
function setGroupPermission(socket, message) {
  if (!canEditGroups(socket))
    return send(socket, {
      type: "room:error",
      message: "Só o Dono ou um Administrador mexe nas permissões dos grupos.",
    });
  const group = findGroup(message?.groupId);
  if (!group)
    return send(socket, {
      type: "room:error",
      message: "Grupo não encontrado.",
    });

  const key = String(message.key ?? "");
  if (!ROOM_KEYS.includes(key))
    return send(socket, {
      type: "room:error",
      message: "Permissão desconhecida.",
    });
  const target = String(message.target ?? "");
  if (!validTarget(target))
    return send(socket, { type: "room:error", message: "Alvo desconhecido." });

  const value = readValue(message.value);
  const nextList = { ...(group.permissoes ?? {}) };
  const ofTarget = { ...(nextList[target] ?? {}) };
  if (value) ofTarget[key] = value;
  else delete ofTarget[key];
  if (Object.keys(ofTarget).length > 0) nextList[target] = ofTarget;
  else delete nextList[target];
  const permissions = cleanRoomPermissions(nextList);

  roomGroups = {
    grupos: (roomGroups?.grupos ?? []).map((item) =>
      item.id === group.id ? withPermissions(item, permissions) : item,
    ),
    soltas: roomGroups?.soltas ?? [],
  };
  saveLayoutToDatabase();
  log.info(
    "sala",
    `${socket.name} changed "${key}" from ${target} in group ${group.nome} to ${value ?? "inherit"}`,
  );

  removeLostAccess();
  announceGroups();
  announceRooms();
  void sendGroupPermissions(socket, { groupId: group.id });
}

/**
 * A separate option, per room: inherit (or not) the exceptions of the group it
 * is in. Reversible — turning it off means only what is in the room itself applies.
 */
function setRoomInheritance(socket, message) {
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, {
      type: "room:error",
      message: "Sala não encontrada.",
    });
  if (!canManagePermissions(socket, room))
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Você não pode mudar as permissões desta sala.",
    });

  const inherit = Boolean(message.inherit);
  if (inherit && !groupOfRoom(roomGroups, room.code))
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Esta sala não está em nenhum grupo para herdar.",
    });

  room.herdaGrupo = inherit;
  if (roomsDb)
    void roomsDb
      .update(room.code, { herdaGrupo: inherit })
      .catch((error) =>
        console.error(
          `[rooms] could not save inheritance for ${room.code}:`,
          error.message,
        ),
      );

  log.info(
    "sala",
    `${socket.name} ${inherit ? "enabled" : "disabled"} group inheritance in ${room.code}`,
    { sala: room.code },
  );

  removeLostAccess(room.code);
  announceRooms();
  void sendRoomPermissions(socket, room.code);
}

/**
 * After changing a permission (room or group), whoever is inside without
 * being able to see it anymore leaves: continuing to hear the room would mean the rule only applies
 * on paper.
 */
function removeLostAccess(code = null) {
  for (const client of sockets.values()) {
    if (!client.roomCode) continue;
    if (code && client.roomCode !== code) continue;
    if (canInRoomFor(client, "acessar", client.roomCode)) continue;
    send(client, {
      type: "access-removed",
      code: client.roomCode,
      message: "Seu acesso a esta sala foi removido.",
    });
    leaveRoom(client, { announce: false });
  }
}

// ---- room permissions ---------------------------------------------------

/**
 * Returns the room's exception map plus who can be a target (roles and accounts).
 * Only answers those who manage the room: it is the same check as writing.
 */
async function sendRoomPermissions(socket, code) {
  const room = rooms.get(text(code, 8).toUpperCase());
  if (!room)
    return send(socket, {
      type: "room:error",
      message: "Sala não encontrada.",
    });
  if (!canManagePermissions(socket, room))
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Você não pode gerenciar as permissões desta sala.",
    });
  try {
    const [roleList, memberList] = await Promise.all([
      accounts?.publicRoles?.() ?? [],
      accounts?.publicMembers?.() ?? [],
    ]);
    const group = groupOfRoom(roomGroups, room.code);
    send(socket, {
      type: "room:permissions",
      code: room.code,
      permanent: Boolean(room.permanente),
      // The room's own exceptions — inheritance is a layer on top, not a copy.
      permissions: room.permissoes ?? {},
      inheritsGroup: Boolean(room.herdaGrupo),
      group: group
        ? {
            id: group.id,
            name: group.nome,
            permissions: group.permissoes ?? {},
          }
        : null,
      catalog: wireCatalog,
      roles: roleList.map(wireRole).filter(Boolean),
      members: memberList.map(wireMember),
    });
  } catch (cause) {
    console.error("[room] permissions:", cause);
    send(socket, {
      type: "room:error",
      code: room.code,
      message: "Não consegui ler as permissões desta sala.",
    });
  }
}

/**
 * Sets (allow/deny) or removes (null = inherit) an exception. After
 * changing it, whoever lost access leaves the room: continuing to hear a room they can no
 * longer see would mean the permission only applies on paper.
 */
function setRoomPermission(socket, message) {
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, {
      type: "room:error",
      message: "Sala não encontrada.",
    });
  if (!canManagePermissions(socket, room))
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Você não pode gerenciar as permissões desta sala.",
    });
  const key = String(message.key ?? "");
  if (!ROOM_KEYS.includes(key))
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Permissão desconhecida.",
    });
  const target = String(message.target ?? "");
  if (!validTarget(target))
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Alvo desconhecido.",
    });

  const value = readValue(message.value);
  const nextList = { ...(room.permissoes ?? {}) };
  const ofTarget = { ...(nextList[target] ?? {}) };
  if (value) ofTarget[key] = value;
  else delete ofTarget[key];
  if (Object.keys(ofTarget).length > 0) nextList[target] = ofTarget;
  else delete nextList[target];
  room.permissoes = cleanRoomPermissions(nextList);
  if (roomsDb)
    void roomsDb
      .update(room.code, { permissoes: room.permissoes })
      .catch((error) =>
        console.error(
          `[rooms] could not save permissions for ${room.code}:`,
          error.message,
        ),
      );

  log.info(
    "sala",
    `${socket.name} changed "${key}" from ${target} in ${room.code} to ${value ?? "inherit"}`,
    { sala: room.code },
  );

  // A single exit for the case: people and bots. There used to be a copy of this loop
  // here, and it did not know about the bot's virtual socket.
  removeLostAccess(room.code);

  // The list carries `podeConversar` and the recalculated room for everyone.
  announceRooms();
  void sendRoomPermissions(socket, room.code);
}

/**
 * Opens a text room for reading and writing, without joining the call. Does not
 * become a member: whoever is already in a voice room stays in it.
 */
async function openTextRoom(socket, message, { passwordChecked = false } = {}) {
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, {
      type: "room:error",
      text: true,
      message: "Sala não encontrada.",
    });
  if (room.tipo !== "texto")
    return send(socket, {
      type: "room:error",
      text: true,
      code: room.code,
      message: "Essa sala é de voz: entre por ela.",
    });
  if (!canInRoomFor(socket, "acessar", room.code))
    return send(socket, {
      type: "access-denied",
      code: room.code,
      message: "Você não tem acesso a esta sala.",
    });
  if (
    !passwordChecked &&
    !isBot(socket) &&
    room.senha &&
    !passwordMatches(room.senha, message.password)
  ) {
    const wrong =
      message.password !== undefined &&
      message.password !== null &&
      message.password !== "";
    if (wrong)
      log.warning(
        "sala",
        `wrong password in text room ${room.code}: ${socket.name}`,
        {
          sala: room.code,
          ip: socket.ip,
        },
      );
    return send(socket, {
      type: "password-required",
      code: room.code,
      wrongAttempt: wrong,
      text: true,
    });
  }
  if (!chat)
    return send(socket, {
      type: "room:error",
      text: true,
      code: room.code,
      message: "O chat não está disponível neste servidor.",
    });
  try {
    await chat.openReading(socket, room.code);
  } catch (cause) {
    console.error("[room] open text room:", cause);
    return send(socket, {
      type: "room:error",
      text: true,
      code: room.code,
      message: "Não consegui abrir o chat desta sala.",
    });
  }
  log.info("sala", `${socket.name} opened text room ${room.code}`, {
    sala: room.code,
    id: socket.id,
  });
  send(socket, {
    type: "room:opened",
    code: room.code,
    roomName: room.name,
    description: room.description,
    icon: room.icon,
    kind: "text",
    canChat: canInRoomFor(socket, "conversar", room.code),
    canAttach: canInRoomFor(socket, "anexar_arquivos", room.code),
    canReadHistory: canInRoomFor(socket, "ler_historico", room.code),
    canSpeak: canInRoomFor(socket, "falar", room.code),
    canCamera: canInRoomFor(socket, "ligar_camera", room.code),
    canShareScreen: canInRoomFor(socket, "compartilhar_tela", room.code),
    canUseEffects: canInRoomFor(socket, "usar_efeitos", room.code),
    canDeleteMessages: canDeleteMessages(socket, room.code),
    canPin: canPinMessages(socket, room.code),
    manage: canManageRoom(socket, room),
  });
}

/**
 * Deletes the room for good (memory, database and chat). Only those who manage it, and never the
 * three default ones. Whoever was inside receives `sala-apagada` and leaves.
 */
function deleteRoom(socket, message) {
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, {
      type: "room:error",
      message: "Sala não encontrada.",
    });
  if (!canManageRoom(socket, room))
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "Você não pode apagar esta sala.",
    });
  if (room.permanente)
    return send(socket, {
      type: "room:error",
      code: room.code,
      message: "As salas padrão não podem ser apagadas.",
    });

  for (const client of [...sockets.values()]) {
    if (client.roomCode !== room.code) continue;
    send(client, {
      type: "room-deleted",
      code: room.code,
      message: "Esta sala foi apagada.",
    });
    leaveRoom(client, { announce: false });
  }

  // Whoever deletes a text room is not inside it (it is a channel): the confirmation
  // notice goes straight to the requester.
  if (socket.roomCode !== room.code)
    send(socket, {
      type: "room-deleted",
      code: room.code,
      message: "Esta sala foi apagada.",
    });

  removeRoom(room);
  log.info("sala", `${socket.name} deleted ${room.code}`, { sala: room.code });
  announceRooms();
}

// client/dist is the front-end build: everything inside is public by
// construction. What must not leak (server.js, .env, package.json) lives outside
// it, so it is enough to prevent leaving the directory and serve only known types.
const mimeTypes = {
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  // RNNoise: the worklet downloads these binaries from the same server.
  ".wasm": "application/wasm",
  ".css": "text/css",
  ".json": "application/json",
  ".map": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

// The client is a single page: any route without an extension returns index so
// the app can handle navigation (an invite link, for example).
function filePath(requestPath) {
  if (requestPath === "/" || !extname(requestPath)) return "index.html";
  try {
    return decodeURIComponent(requestPath).slice(1);
  } catch {
    return null; // malformed percent-encoding: not a path that exists here
  }
}

/** Who is on the other side: behind Cloudflare/proxy its header wins. */
function requestIp(request) {
  return (
    request.headers["cf-connecting-ip"] ||
    String(request.headers["x-forwarded-for"] ?? "")
      .split(",")[0]
      .trim() ||
    request.socket?.remoteAddress ||
    "?"
  );
}

/** Public origin as seen by the client (proxy headers first). */
function publicServerUrl(request) {
  const proto =
    String(request.headers["x-forwarded-proto"] ?? "")
      .split(",")[0]
      .trim() ||
    (request.socket?.encrypted ? "https" : "http");
  const host = request.headers["x-forwarded-host"] || request.headers.host;
  return host ? `${proto}://${host}` : null;
}

/** Addresses of the machine running the server; loopback is always included. */
const hostMachineAddresses = (() => {
  const addresses = new Set(["127.0.0.1", "::1"]);
  for (const list of Object.values(networkInterfaces())) {
    for (const item of list ?? []) {
      if (!item.internal) addresses.add(item.address);
    }
  }
  return addresses;
})();

const normalizedAddress = (address) =>
  String(address ?? "").replace(/^::ffff:/, "");

/**
 * The host is the machine running the server, not the first account. The source
 * address of the connection must not come from X-Forwarded-For: a proxy header
 * would let any client claim to be local.
 */
function isHostMachine(request) {
  const address = normalizedAddress(request?.socket?.remoteAddress);
  return Boolean(address) && hostMachineAddresses.has(address);
}

const AVATAR_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

async function serveAvatar(url, response) {
  const match = /^\/avatar\/([0-9a-f-]{36})\.(png|jpg|jpeg|gif|webp)$/i.exec(
    url.pathname,
  );
  if (!match || !avatarStorage) return response.writeHead(404).end();
  try {
    const file = await avatarStorage.open(match[1]);
    response.writeHead(200, {
      ...AVATAR_CORS,
      "Content-Type":
        AVATAR_MIME[match[2].toLowerCase()] ?? "application/octet-stream",
      "Content-Length": file.size,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    file.stream.pipe(response);
  } catch {
    response.writeHead(404).end();
  }
}

async function uploadAvatar(request, response) {
  const token = String(request.headers.authorization ?? "").split(" ")[1];
  // Published mode authenticates by access JWT; local mode by the opaque session
  // token of the socket. Guests use the same token, so they can also choose an image.
  const socket = accounts
    ? await accounts.socketByAccess(token)
    : [...sockets.values()].find((item) => item.token === token && item.name);
  if (!socket?.name) {
    response.writeHead(401, { "Content-Type": "application/json" });
    return response.end(
      JSON.stringify({ erro: "Entre antes de escolher uma imagem." }),
    );
  }
  if (!avatarStorage) {
    response.writeHead(503, { "Content-Type": "application/json" });
    return response.end(JSON.stringify({ erro: "Avatares indisponíveis." }));
  }
  const mime = String(request.headers["content-type"] ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const ext = AVATAR_EXT[mime];
  if (!ext) {
    response.writeHead(415, { "Content-Type": "application/json" });
    return response.end(
      JSON.stringify({ erro: "Envie PNG, JPG, GIF ou WebP." }),
    );
  }
  const limitMb = Number(process.env.VERTICE_AVATAR_MAX_MB ?? 0);
  const limit = limitMb > 0 ? limitMb * 1024 * 1024 : Number.POSITIVE_INFINITY;
  try {
    const cleaned = await sanitizeUpload(request, { mime, byteLimit: limit });
    const saved = await avatarStorage.save(cleaned.stream, limit, cleaned.size);
    const url = `/avatar/${saved.id}.${ext}`;
    const previous = avatarOf(socket);
    let profile;
    if (accounts && socket.conta?.id) {
      // Published account: the accounts module updates the profile and resends it
      // to every socket of the account.
      profile = await accounts.setAvatar(socket.conta.id, {
        avatar: url,
        mime,
      });
    } else if (socket.user) {
      // In-memory account in local mode.
      socket.user.avatar = url;
      socket.user.avatarMime = mime;
      await applyLocalAvatar(socket.user);
      profile = localProfile(socket.user, socket.hostMachine);
    } else {
      // Guest, local or published: the image lives with the session.
      socket.avatar = url;
      socket.avatarMime = mime;
      profile = guestProfileOf(socket);
      send(socket, { type: "account:profile", profile: wireProfile(profile) });
      if (socket.roomCode) updateMember(socket, {});
      announceRooms();
    }
    if (previous && previous !== url) {
      const old = /^\/avatar\/([0-9a-f-]{36})\./.exec(previous);
      if (old) await avatarStorage.delete(old[1]).catch(() => undefined);
    }
    response.writeHead(200, {
      ...AVATAR_CORS,
      "Content-Type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify({ perfil: profile }));
  } catch (cause) {
    const tooLarge = cause?.constructor?.name === "FileTooLarge";
    response.writeHead(tooLarge ? 413 : 500, {
      "Content-Type": "application/json",
    });
    const tooLargeMessage =
      limitMb > 0
        ? `Imagem muito grande (máx. ${limitMb} MB).`
        : "Falha ao salvar a imagem.";
    response.end(
      JSON.stringify({
        erro: tooLarge ? tooLargeMessage : "Falha ao salvar a imagem.",
      }),
    );
  }
}

function readJsonBody(request, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("body too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        resolve(
          chunks.length
            ? JSON.parse(Buffer.concat(chunks).toString("utf8"))
            : {},
        );
      } catch (cause) {
        reject(cause);
      }
    });
    request.on("error", reject);
  });
}

/** Local host socket from the HTTP session token; null outside local mode. */
function localSocketFromRequest(request) {
  if (accounts) return null;
  const token = String(request.headers.authorization ?? "").split(" ")[1];
  if (!token) return null;
  return [...sockets.values()].find((socket) => socket.token === token) ?? null;
}

function localAccountSummary(user, currentId) {
  const online = [...sockets.values()].some(
    (socket) => socket.user?.id === user.id,
  );
  return {
    id: user.id,
    username: user.username,
    exibicao: localAccountVisibleName(user),
    current: user.id === currentId,
    online,
    avatar: user.avatar ?? null,
    avatarMime: user.avatarMime ?? null,
  };
}

async function listLocalAccounts(request, response) {
  const socket = localSocketFromRequest(request);
  if (!socket)
    return response
      .writeHead(401, { "Content-Type": "application/json" })
      .end(JSON.stringify({ erro: "Entre com uma conta local." }));
  if (!isHostMachine(request))
    return response.writeHead(403, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        erro: "Só a máquina que hospeda o servidor gerencia as contas locais.",
      }),
    );
  const contas = [...users.values()]
    .sort((a, b) => Number(a.criadaEm ?? 0) - Number(b.criadaEm ?? 0))
    .map((user) => localAccountSummary(user, socket.user?.id ?? null));
  response.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify({ contas }));
}

async function setLocalPassword(request, response, accountId) {
  const socket = localSocketFromRequest(request);
  if (!socket)
    return response
      .writeHead(401, { "Content-Type": "application/json" })
      .end(JSON.stringify({ erro: "Entre com uma conta local." }));
  if (!isHostMachine(request))
    return response.writeHead(403, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        erro: "Só a máquina que hospeda o servidor gerencia as contas locais.",
      }),
    );
  const user = [...users.values()].find((item) => item.id === accountId);
  if (!user)
    return response
      .writeHead(404, { "Content-Type": "application/json" })
      .end(JSON.stringify({ erro: "Conta não encontrada." }));
  try {
    const body = await readJsonBody(request);
    const password = String(body.senha ?? "");
    if (password.length < 4)
      return response
        .writeHead(400, { "Content-Type": "application/json" })
        .end(
          JSON.stringify({ erro: "A senha precisa de 4 caracteres ou mais." }),
        );
    delete user.password;
    Object.assign(user, localPasswordHash(password));
    await saveLocalUsers();
    response.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify({ ok: true }));
  } catch {
    response.writeHead(400, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ erro: "Pedido inválido." }));
  }
}

function disconnectLocalUser(user) {
  for (const socket of [...sockets.values()]) {
    if (socket.user !== user) continue;
    leaveRoom(socket);
    socket.user = null;
    socket.name = null;
    send(socket, { type: "logged-out" });
    try {
      socket.close(4003, "conta removida");
    } catch {
      /* already closed */
    }
  }
  for (const [token, session] of [...sessionList]) {
    if (session.user !== user) continue;
    clearTimeout(session.timer);
    sessionList.delete(token);
  }
  announceRooms();
  void announcePeople();
}

async function removeLocalAccount(request, response, accountId) {
  const socket = localSocketFromRequest(request);
  if (!socket)
    return response
      .writeHead(401, { "Content-Type": "application/json" })
      .end(JSON.stringify({ erro: "Entre com uma conta local." }));
  if (!isHostMachine(request))
    return response.writeHead(403, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        erro: "Só a máquina que hospeda o servidor gerencia as contas locais.",
      }),
    );
  const user = [...users.values()].find((item) => item.id === accountId);
  if (!user)
    return response
      .writeHead(404, { "Content-Type": "application/json" })
      .end(JSON.stringify({ erro: "Conta não encontrada." }));
  if (socket.user && user.id === socket.user.id)
    return response
      .writeHead(400, { "Content-Type": "application/json" })
      .end(JSON.stringify({ erro: "Você não pode excluir a própria conta." }));
  users.delete(user.username);
  await saveLocalUsers();
  disconnectLocalUser(user);
  response.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify({ ok: true }));
}

const CENTRAL_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

function centralJson(response, status, body) {
  response.writeHead(status, {
    ...CENTRAL_CORS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

/** Local account from an HTTP request: JWT in server mode, seat token in local mode. */
async function localAccountFromRequest(request) {
  if (accounts) {
    const token = String(request.headers.authorization ?? "").split(" ")[1];
    if (!token) return null;
    try {
      const result = await accounts.service.authenticate({ token });
      return result?.conta ?? null;
    } catch {
      return null;
    }
  }
  return localSocketFromRequest(request)?.user ?? null;
}

function serveCentralPage(response) {
  response.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob: https: http:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  });
  response.end(centralPageHtml());
}

async function centralLogin(request, response) {
  if (!accounts)
    return centralJson(response, 503, {
      error: "Central accounts are not enabled on this server.",
    });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  try {
    const result = await accounts.service.login({
      usuario: body.usuario ?? body.username,
      senha: body.senha ?? body.password,
      ip: requestIp(request),
    });
    return centralJson(response, 200, {
      access: result.acesso,
      refresh: result.refresh,
      expiresAt: result.expiraEm,
      refreshExpiresAt: result.refreshExpiraEm,
      profile: wireProfile(result.perfil),
    });
  } catch (cause) {
    return centralJson(response, 401, {
      error: cause?.message ?? "Could not sign in to the central account.",
    });
  }
}

async function centralRegister(request, response) {
  if (!accounts)
    return centralJson(response, 503, {
      error: "Central accounts are not enabled on this server.",
    });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  try {
    const result = await accounts.service.register({
      usuario: body.usuario ?? body.username,
      senha: body.senha ?? body.password,
      ip: requestIp(request),
    });
    return centralJson(response, 201, {
      access: result.acesso,
      refresh: result.refresh,
      expiresAt: result.expiraEm,
      refreshExpiresAt: result.refreshExpiraEm,
      profile: wireProfile(result.perfil),
    });
  } catch (cause) {
    return centralJson(response, 400, {
      error: cause?.message ?? "Could not create the central account.",
    });
  }
}

async function centralLinkToken(request, response, url) {
  if (!accounts || !hostIdentity)
    return centralJson(response, 503, {
      error: "Central linking is not available on this server.",
    });
  const token = String(request.headers.authorization ?? "").split(" ")[1];
  let auth = null;
  try {
    auth = token ? await accounts.service.authenticate({ token }) : null;
  } catch {
    auth = null;
  }
  if (!auth?.conta?.id)
    return centralJson(response, 401, { error: "Sign in to the central account first." });
  const audience = String(url.searchParams.get("aud") ?? "").trim();
  if (!/^srv_[0-9A-Z]{10}$/.test(audience))
    return centralJson(response, 400, { error: "Invalid target server." });
  const issuerUrl = publicServerUrl(request);
  if (!issuerUrl)
    return centralJson(response, 400, { error: "Could not determine the issuer URL." });
  const result = hostIdentity.linkToken({
    issuerUrl,
    audience,
    subject: auth.conta.id,
    username: auth.conta.usuario,
    name: auth.conta.exibicao ?? auth.conta.usuario,
    picture: auth.conta.avatar ?? null,
  });
  return centralJson(response, 200, {
    token: result.token,
    expiresAt: result.payload.exp,
  });
}

/** Issues a one-time code for the official link window (requires central login). */
async function centralAuthorizeRequest(request, response) {
  if (!accounts || !hostIdentity || !centralAuthorize)
    return centralJson(response, 503, {
      error: "Central authorization is not available on this server.",
    });
  const account = await centralAccountFromRequest(request);
  if (!account)
    return centralJson(response, 401, {
      error: "Sign in to the central account first.",
    });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  try {
    const result = centralAuthorize.authorize({
      target: body.target,
      subject: account.id,
      username: account.usuario,
      name: account.exibicao ?? account.usuario,
      picture: account.avatar ?? null,
      challenge: body.challenge,
      origin: body.origin,
      serverName: body.name,
    });
    return centralJson(response, 200, result);
  } catch (cause) {
    return centralJson(response, 400, {
      error: cause?.message ?? "Invalid authorization request.",
    });
  }
}

/**
 * Exchanges the one-time code + PKCE verifier for a signed link token. The
 * official access token never reaches this endpoint or the community.
 */
async function centralTokenExchange(request, response) {
  if (!hostIdentity || !centralAuthorize)
    return centralJson(response, 503, {
      error: "Central linking is not available on this server.",
    });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  let grant;
  try {
    grant = centralAuthorize.redeem({
      code: body.code,
      verifier: body.verifier,
      target: body.target,
    });
  } catch (cause) {
    return centralJson(response, 400, {
      error: cause?.message ?? "Invalid link code.",
    });
  }
  const issuerUrl = publicServerUrl(request);
  if (!issuerUrl)
    return centralJson(response, 400, {
      error: "Could not determine the issuer URL.",
    });
  const result = hostIdentity.linkToken({
    issuerUrl,
    audience: grant.target,
    subject: grant.subject,
    username: grant.username,
    name: grant.name,
    picture: grant.picture,
  });
  // The provider records the destination itself now that the code was
  // redeemed, instead of trusting a later client-reported request.
  try {
    centralLinks?.add(grant.subject, {
      serverId: grant.target,
      serverUrl: grant.origin,
      serverName: grant.serverName,
      handle: grant.username,
    });
  } catch {
    /* the signed token is still valid; the registry can be repaired later */
  }
  return centralJson(response, 200, {
    token: result.token,
    expiresAt: result.payload.exp,
  });
}

class CentralTokenError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Verifies a signed link token against the issuer's public document. */
async function verifyCentralToken(token) {
  if (!hostIdentity) throw new CentralTokenError("Central linking is unavailable.", 503);
  let unverified;
  try {
    const [encoded] = String(token ?? "").split(".");
    unverified = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new CentralTokenError("Invalid central token.", 400);
  }
  if (!unverified?.iss || !centralIssuerAllowed(unverified.iss))
    throw new CentralTokenError(
      "This central issuer is not trusted by this server.",
      403,
    );
  let document;
  try {
    const issuerResponse = await fetch(
      `${new URL(unverified.iss).origin}/.well-known/vertice-server`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!issuerResponse.ok) throw new Error(`HTTP ${issuerResponse.status}`);
    document = await issuerResponse.json();
  } catch {
    throw new CentralTokenError("Could not reach the central server.", 502);
  }
  if (!verifyHostDocument(document))
    throw new CentralTokenError("The central server identity is invalid.", 502);
  if (document.server_id !== unverified.iss_id)
    throw new CentralTokenError(
      "The central server identity does not match the token.",
      502,
    );
  const payload = verifyLinkToken(token, document.public_key, {
    audience: hostIdentity.serverId,
  });
  if (!payload)
    throw new CentralTokenError("The central token is invalid or expired.", 401);
  return payload;
}

async function linkCentralAccount(request, response) {
  if (!hostIdentity)
    return centralJson(response, 503, {
      error: "Central linking is not available on this server.",
    });
  const localToken = String(request.headers.authorization ?? "").split(" ")[1];
  let localAuth = null;
  let localSocket = null;
  if (accounts) {
    try {
      localAuth = localToken
        ? await accounts.service.authenticate({ token: localToken })
        : null;
    } catch {
      localAuth = null;
    }
  } else {
    localSocket = localSocketFromRequest(request);
  }
  const localAccountId =
    localAuth?.conta?.id ?? localSocket?.user?.id ?? null;
  if (!localAccountId)
    return centralJson(response, 401, { error: "Sign in to this server first." });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  let payload;
  try {
    payload = await verifyCentralToken(body.token);
  } catch (cause) {
    return centralJson(response, cause.status ?? 400, {
      error: cause.message ?? "Invalid central token.",
    });
  }
  const provider = `vertice:${payload.iss_id ?? new URL(payload.iss).origin}`;
  try {
    if (accounts) {
      await accounts.linkIdentity(localAccountId, {
        provider,
        subject: payload.sub,
        nome: payload.name ?? payload.username,
        email: null,
      });
    } else {
      localSocket.user.central = {
        provider,
        subject: payload.sub,
        username: payload.username,
        displayName: payload.name,
        linkedAt: Date.now(),
      };
      await saveLocalUsers();
      send(localSocket, {
        type: "account:profile",
        profile: wireProfile(
          localProfile(localSocket.user, localSocket.hostMachine),
        ),
      });
    }
    return centralJson(response, 200, {
      linked: true,
      provider,
      subject: payload.sub,
      username: payload.username,
      displayName: payload.name,
    });
  } catch (cause) {
    return centralJson(response, 409, {
      error: cause?.message ?? "Could not link the central account.",
    });
  }
}

/**
 * Starts the separate official window. The client opens a popup immediately
 * (so the browser does not block it) and then navigates it to `url`. The
 * verifier stays on this server; the window only receives the challenge.
 */
async function centralStart(request, response) {
  if (!hostIdentity || !centralFlow)
    return centralJson(response, 503, {
      error: "Central linking is not available on this server.",
    });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  const mode = body.mode === "link" ? "link" : body.mode === "login" ? "login" : null;
  if (!mode)
    return centralJson(response, 400, { error: "Invalid link mode." });
  let accountId = null;
  if (mode === "link") {
    const account = await localAccountFromRequest(request);
    if (!account)
      return centralJson(response, 401, {
        error: "Sign in to this server first.",
      });
    accountId = account.id;
  }
  const centralUrl = centralBaseUrl();
  if (!centralIssuerAllowed(centralUrl))
    return centralJson(response, 503, {
      error: "The central provider is not trusted by this server.",
    });
  const serverOrigin = publicServerUrl(request);
  if (!serverOrigin)
    return centralJson(response, 400, {
      error: "Could not determine this server's public address.",
    });
  const lang = ["pt", "en", "es"].includes(body.lang) ? body.lang : "pt";
  const started = centralFlow.start({
    accountId,
    centralUrl,
    serverId: hostIdentity.serverId,
    serverOrigin,
    serverName: serverIdentity?.get?.().name ?? hostIdentity.name,
    lang,
    mode,
  });
  return centralJson(response, 200, started);
}

/**
 * Local-mode lookup for an official identity. The official server id may
 * change when that installation is rebuilt; the subject still identifies the
 * account, so a Vértice link survives the change.
 */
function localCentralUser(provider, subject) {
  if (!provider || !subject) return null;
  const candidates = [...users.values()].filter(
    (user) => user.central?.subject === subject,
  );
  return (
    candidates.find((user) => user.central?.provider === provider) ??
    (String(provider).startsWith("vertice:")
      ? candidates.find((user) =>
          String(user.central?.provider ?? "").startsWith("vertice:"),
        )
      : null) ??
    null
  );
}

/**
 * Completes a pending request after the official window returns the code.
 * The community redeems the code with its PKCE verifier, verifies the signed
 * link token and only then links the identity (or returns the token so the
 * client can sign in through the existing `login:central` path).
 */
async function centralComplete(request, response) {
  if (!hostIdentity || !centralFlow)
    return centralJson(response, 503, {
      error: "Central linking is not available on this server.",
    });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  const state = String(body.state ?? "");
  const code = String(body.code ?? "");
  if (!state || !code)
    return centralJson(response, 400, { error: "Invalid link request." });
  const pending = centralFlow.take(state);
  if (!pending)
    return centralJson(response, 410, {
      error: "This link request expired. Try again.",
    });
  if (pending.accountId) {
    const account = await localAccountFromRequest(request);
    if (!account || account.id !== pending.accountId)
      return centralJson(response, 401, {
        error: "Sign in to this server first.",
      });
  }

  let token;
  try {
    const exchange = await fetch(
      new URL("/api/central/token", pending.centralUrl).href,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          verifier: pending.verifier,
          target: pending.serverId,
        }),
        signal: AbortSignal.timeout(5000),
      },
    );
    const result = await exchange.json().catch(() => ({}));
    if (!exchange.ok)
      throw new Error(result.error ?? `HTTP ${exchange.status}`);
    token = result.token;
    if (!token) throw new Error("The central server did not return a link token.");
  } catch (cause) {
    return centralJson(response, 502, {
      error: cause?.message ?? "Could not complete the central link.",
    });
  }

  let payload;
  try {
    payload = await verifyCentralToken(token);
  } catch (cause) {
    return centralJson(response, cause.status ?? 502, {
      error: cause.message ?? "Invalid central token.",
    });
  }
  const provider = `vertice:${payload.iss_id ?? new URL(payload.iss).origin}`;

  if (pending.accountId) {
    if (accounts) {
      try {
        await accounts.linkIdentity(pending.accountId, {
          provider,
          subject: payload.sub,
          nome: payload.name ?? payload.username,
          email: null,
        });
      } catch (cause) {
        return centralJson(response, 409, {
          error: cause?.message ?? "Could not link the central account.",
        });
      }
    } else {
      const user = [...users.values()].find(
        (item) => item.id === pending.accountId,
      );
      if (!user)
        return centralJson(response, 409, {
          error: "Local account not found.",
        });
      user.central = {
        provider,
        subject: payload.sub,
        username: payload.username,
        displayName: payload.name,
        linkedAt: Date.now(),
      };
      await saveLocalUsers();
      for (const socket of sockets.values()) {
        if (socket.user !== user) continue;
        send(socket, {
          type: "account:profile",
          profile: wireProfile(localProfile(user, socket.hostMachine)),
        });
      }
    }
    return centralJson(response, 200, {
      linked: true,
      provider,
      subject: payload.sub,
      username: payload.username,
      displayName: payload.name,
    });
  }

  if (accounts) {
    const link = await accounts.centralLink(provider, payload.sub);
    return centralJson(response, 200, {
      linked: Boolean(link),
      handle: link?.handle ?? null,
      displayName: link?.displayName ?? null,
      suggestedHandle: payload.username,
      token,
    });
  }
  const local = localCentralUser(provider, payload.sub);
  return centralJson(response, 200, {
    linked: Boolean(local),
    handle: local?.username ?? null,
    displayName: local?.exibicao ?? null,
    suggestedHandle: payload.username,
    token,
  });
}

/**
 * Recognizes the regular session this browser already has on the official
 * origin, without rotating its refresh token. The central link window uses it
 * to skip the password form when the person is already signed in.
 */
async function centralSession(request, response) {
  if (!accounts)
    return centralJson(response, 503, {
      error: "Central accounts are not enabled on this server.",
    });
  const origin = String(request.headers.origin ?? "");
  const ownOrigin = publicServerUrl(request);
  if (origin && ownOrigin && origin !== ownOrigin)
    return centralJson(response, 403, { error: "Origin not allowed." });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  try {
    const result = await accounts.service.peek({ refresh: body.refresh });
    return centralJson(response, 200, {
      access: result.acesso,
      expiresAt: result.expiraEm,
      profile: wireProfile(result.perfil),
    });
  } catch (cause) {
    return centralJson(response, 401, {
      error: cause?.message ?? "The official session expired.",
    });
  }
}

async function centralRefresh(request, response) {
  if (!accounts)
    return centralJson(response, 503, {
      error: "Central accounts are not enabled on this server.",
    });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  try {
    const result = await accounts.service.renew({
      refresh: body.refresh,
      ip: requestIp(request),
    });
    return centralJson(response, 200, {
      access: result.acesso,
      refresh: result.refresh,
      expiresAt: result.expiraEm,
      refreshExpiresAt: result.refreshExpiraEm,
      profile: wireProfile(result.perfil),
    });
  } catch (cause) {
    return centralJson(response, 401, {
      error: cause?.message ?? "The central session expired.",
    });
  }
}

async function centralStatus(request, response) {
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  let payload;
  try {
    payload = await verifyCentralToken(body.token);
  } catch (cause) {
    return centralJson(response, cause.status ?? 400, {
      error: cause.message ?? "Invalid central token.",
    });
  }
  const provider = `vertice:${payload.iss_id ?? new URL(payload.iss).origin}`;
  if (accounts) {
    const link = await accounts.centralLink(provider, payload.sub);
    return centralJson(response, 200, {
      linked: Boolean(link),
      handle: link?.handle ?? null,
      displayName: link?.displayName ?? null,
      suggestedHandle: payload.username,
    });
  }
  const local = localCentralUser(provider, payload.sub);
  return centralJson(response, 200, {
    linked: Boolean(local),
    handle: local?.username ?? null,
    displayName: local?.exibicao ?? null,
    suggestedHandle: payload.username,
  });
}

async function centralAccountFromRequest(request) {
  if (!accounts) return null;
  const token = String(request.headers.authorization ?? "").split(" ")[1];
  try {
    const result = token
      ? await accounts.service.authenticate({ token })
      : null;
    return result?.conta?.id ? result.conta : null;
  } catch {
    return null;
  }
}

async function centralLinksList(request, response) {
  const account = await centralAccountFromRequest(request);
  if (!account)
    return centralJson(response, 401, { error: "Sign in to the central account first." });
  return centralJson(response, 200, { links: centralLinks?.list(account.id) ?? [] });
}

async function centralLinksAdd(request, response) {
  const account = await centralAccountFromRequest(request);
  if (!account)
    return centralJson(response, 401, { error: "Sign in to the central account first." });
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return centralJson(response, 400, { error: "Invalid request." });
  }
  try {
    const link = centralLinks.add(account.id, {
      serverId: body.server_id,
      serverUrl: body.server_url,
      serverName: body.server_name ?? null,
      handle: body.handle,
    });
    return centralJson(response, 201, { link });
  } catch (cause) {
    return centralJson(response, 400, {
      error: cause?.message ?? "Could not record the link.",
    });
  }
}

async function centralLinksRemove(request, response, id) {
  const account = await centralAccountFromRequest(request);
  if (!account)
    return centralJson(response, 401, { error: "Sign in to the central account first." });
  return centralJson(response, 200, {
    removed: Boolean(centralLinks?.remove(account.id, id)),
  });
}

async function handleCentralLogin(socket, message) {
  try {
    const payload = await verifyCentralToken(message.token);
    const provider = `vertice:${payload.iss_id ?? new URL(payload.iss).origin}`;
    const handle = text(message.handle, 20).toLowerCase();
    if (accounts) {
      const existing = await accounts.centralLink(provider, payload.sub);
      if (!existing && !handle) {
        send(socket, {
          type: "auth-error",
          message: "Escolha um @ para este servidor.",
          errorCode: "central_handle_required",
          suggestedHandle: payload.username,
        });
        return;
      }
      await accounts.loginCentral(socket, {
        provider,
        subject: payload.sub,
        username: payload.username,
        displayName: payload.name,
        avatar: payload.picture,
        handle: handle || undefined,
        ip: socket.ip,
      });
      syncMemberIdentity(socket);
      if (await rejectBannedTag(socket)) return;
      return;
    }

    let user = localCentralUser(provider, payload.sub);
    if (user && user.central?.provider !== provider) {
      user.central.provider = provider;
      await saveLocalUsers();
    }
    if (!user) {
      if (!handle) {
        send(socket, {
          type: "auth-error",
          message: "Escolha um @ para este servidor.",
          errorCode: "central_handle_required",
          suggestedHandle: payload.username,
        });
        return;
      }
      if (!/^[a-z0-9_.-]{3,20}$/.test(handle)) {
        send(socket, {
          type: "auth-error",
          message: "Use um @ de 3 a 20 caracteres, com letras, números, ponto, hífen ou sublinhado.",
          errorCode: "central_handle_invalid",
        });
        return;
      }
      if (users.has(handle)) {
        send(socket, {
          type: "auth-error",
          message: "Esse @ já está em uso neste servidor. Escolha outro.",
          errorCode: "central_handle_taken",
        });
        return;
      }
      user = {
        id: randomUUID(),
        username: handle,
        senhaSal: null,
        senhaChave: null,
        exibicao: text(payload.name, 20) || handle,
        avatar: payload.picture ?? null,
        avatarMime: null,
        idioma: null,
        usuarioTrocadoEm: null,
        criadaEm: Date.now(),
        central: {
          provider,
          subject: payload.sub,
          username: payload.username,
          displayName: payload.name,
          linkedAt: Date.now(),
        },
      };
      users.set(handle, user);
      await saveLocalUsers();
    }
    socket.user = user;
    socket.name = localAccountVisibleName(user);
    syncMemberIdentity(socket);
    send(socket, {
      type: "authenticated",
      userName: socket.name,
      account: true,
      profile: wireProfile(localProfile(user, socket.hostMachine)),
    });
    send(socket, { type: "rooms", rooms: roomList(socket) });
    sendGroups(socket);
    log.info("conta", `central login: ${user.username}`, { ip: socket.ip });
  } catch (cause) {
    send(socket, {
      type: "auth-error",
      message:
        cause?.message ??
        "Não foi possível entrar com a conta oficial. Tente de novo.",
      errorCode:
        cause?.code === "conflito"
          ? "central_handle_taken"
          : "central_auth",
    });
  }
}

const requestHandler = async (request, response) => {
  // A blocked IP cannot load even the client or the chat files.
  if (await bans.active(requestIp(request)))
    return response
      .writeHead(403, { "Content-Type": "text/plain; charset=utf-8" })
      .end("Acesso bloqueado.");
  // Route matrix: unknown /api is a JSON 404, never the SPA index.
  const requestUrl = new URL(
    request.url,
    `http://${request.headers.host || "localhost"}`,
  );
  // Public identity used by the desktop rail before any sign-in. The icon is
  // served by the avatar route; this only points at it.
  if (requestUrl.pathname === "/server-info" && request.method === "OPTIONS") {
    response.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Cache-Control, Pragma",
    });
    return response.end();
  }
  if (requestUrl.pathname === "/server-info" && request.method === "GET") {
    response.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    return response.end(
      JSON.stringify(serverIdentity?.get() ?? { name: "", icon: null }),
    );
  }
  if (
    requestUrl.pathname === "/.well-known/vertice-server" &&
    request.method === "GET"
  ) {
    if (!hostIdentity)
      return response
        .writeHead(503, { "Content-Type": "application/json; charset=utf-8" })
        .end(JSON.stringify({ error: "Server identity not ready." }));
    response.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    const url = publicServerUrl(request);
    return response.end(
      JSON.stringify(
        hostIdentity.doc(url, { official: isOfficialServer(url) }),
      ),
    );
  }
  if (
    requestUrl.pathname === "/.well-known/vertice-server" &&
    request.method === "OPTIONS"
  ) {
    response.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Cache-Control, Pragma",
    });
    return response.end();
  }
  if (
    (requestUrl.pathname === "/central" ||
      requestUrl.pathname === "/central/") &&
    request.method === "GET"
  )
    return serveCentralPage(response);
  if (
    requestUrl.pathname.startsWith("/api/central/") ||
    requestUrl.pathname === "/api/account/central/link" ||
    requestUrl.pathname === "/api/account/central/status" ||
    requestUrl.pathname === "/api/account/central/start" ||
    requestUrl.pathname === "/api/account/central/complete"
  ) {
    if (request.method === "OPTIONS") {
      response.writeHead(204, CENTRAL_CORS).end();
      return;
    }
    if (requestUrl.pathname === "/api/central/login" && request.method === "POST")
      return centralLogin(request, response);
    if (
      requestUrl.pathname === "/api/central/register" &&
      request.method === "POST"
    )
      return centralRegister(request, response);
    if (
      requestUrl.pathname === "/api/central/refresh" &&
      request.method === "POST"
    )
      return centralRefresh(request, response);
    if (
      requestUrl.pathname === "/api/central/session" &&
      request.method === "POST"
    )
      return centralSession(request, response);
    if (
      requestUrl.pathname === "/api/central/authorize" &&
      request.method === "POST"
    )
      return centralAuthorizeRequest(request, response);
    if (
      requestUrl.pathname === "/api/central/token" &&
      request.method === "POST"
    )
      return centralTokenExchange(request, response);
    if (
      requestUrl.pathname === "/api/account/central/status" &&
      request.method === "POST"
    )
      return centralStatus(request, response);
    if (
      requestUrl.pathname === "/api/account/central/start" &&
      request.method === "POST"
    )
      return centralStart(request, response);
    if (
      requestUrl.pathname === "/api/account/central/complete" &&
      request.method === "POST"
    )
      return centralComplete(request, response);
    if (
      requestUrl.pathname === "/api/central/link-token" &&
      request.method === "GET"
    )
      return centralLinkToken(request, response, requestUrl);
    if (
      requestUrl.pathname === "/api/account/central/link" &&
      request.method === "POST"
    )
      return linkCentralAccount(request, response);
    if (requestUrl.pathname === "/api/central/links" && request.method === "GET")
      return centralLinksList(request, response);
    if (
      requestUrl.pathname === "/api/central/links" &&
      request.method === "POST"
    )
      return centralLinksAdd(request, response);
    {
      const match = /^\/api\/central\/links\/([0-9a-f-]{36})$/.exec(
        requestUrl.pathname,
      );
      if (match && request.method === "DELETE")
        return centralLinksRemove(request, response, match[1]);
    }
    return centralJson(response, 404, { error: "Not found." });
  }
  if (httpPolicy(request.method, requestUrl.pathname).acesso === "inexistente")
    return response
      .writeHead(404, { "Content-Type": "application/json; charset=utf-8" })
      .end(JSON.stringify({ erro: "Não encontrado." }));
  if (request.url?.startsWith("/api/bots")) {
    if (bots && (await bots.onHttp(request, response))) return;
    return response
      .writeHead(bots ? 404 : 503, {
        "Content-Type": "application/json; charset=utf-8",
      })
      .end(
        JSON.stringify({
          erro: bots ? "Não encontrado." : "Bots desligados neste servidor.",
        }),
      );
  }
  if (request.url?.startsWith("/chat/")) {
    if (chat && (await chat.onHttp(request, response))) return;
    return response.writeHead(chat ? 404 : 503).end();
  }
  if (request.url?.startsWith("/efeitos")) {
    if (effects) {
      try {
        if (await effects.onHttp(request, response)) return;
      } catch (cause) {
        console.error("[efeitos]", cause);
        if (!response.headersSent) response.writeHead(500).end();
        else response.destroy();
        return;
      }
    }
    return response.writeHead(effects ? 404 : 503).end();
  }
  if (requestUrl.pathname === "/conta/avatar" && request.method === "OPTIONS") {
    response.writeHead(204, AVATAR_CORS).end();
    return;
  }
  if (requestUrl.pathname === "/conta/avatar" && request.method === "POST")
    return uploadAvatar(request, response);
  if (requestUrl.pathname.startsWith("/avatar/") && request.method === "GET")
    return serveAvatar(requestUrl, response);

  if (requestUrl.pathname === "/local/contas" && request.method === "GET")
    return listLocalAccounts(request, response);
  {
    const match = /^\/local\/contas\/([0-9a-f-]{36})\/senha$/.exec(
      requestUrl.pathname,
    );
    if (match && request.method === "POST")
      return setLocalPassword(request, response, match[1]);
  }
  {
    const match = /^\/local\/contas\/([0-9a-f-]{36})$/.exec(
      requestUrl.pathname,
    );
    if (match && request.method === "DELETE")
      return removeLocalAccount(request, response, match[1]);
  }
  if (homeRoutes && (await homeRoutes(request, response, requestUrl))) return;
  if (appRoutes && (await appRoutes(request, response, requestUrl))) return;
  if (releaseRoutes && (await releaseRoutes(request, response, requestUrl)))
    return;
  if (themeRoutes && (await themeRoutes(request, response, requestUrl))) return;
  const requestPath = requestUrl.pathname;
  // Runtime config: the client reads the instance's default language without a rebuild.
  if (requestPath === "/config.js") {
    response.writeHead(200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    const centralUrl = centralBaseUrl();
    const officialThemesUrl = officialThemesBaseUrl();
    const ourtuberPipedApis = String(
      process.env.VERTICE_OURTUBER_PIPED_APIS || "",
    )
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    return response.end(
      [
        `window.__VERTICE_IDIOMA__ = ${JSON.stringify(instanceLanguage())};`,
        `window.__VERTICE_CENTRAL_URL__ = ${JSON.stringify(centralUrl)};`,
        `window.__VERTICE_OFFICIAL_THEMES_URL__ = ${JSON.stringify(officialThemesUrl)};`,
        `window.__VERTICE_OURTUBER_PIPED__ = ${JSON.stringify(ourtuberPipedApis)};`,
      ].join("\n"),
    );
  }
  const relativePath = filePath(requestPath);
  if (!relativePath) return response.writeHead(404).end("Not found");
  const resolvedPath = normalize(join(root, relativePath));
  if (!resolvedPath.startsWith(root))
    return response.writeHead(403).end("Forbidden");
  const kind = mimeTypes[extname(resolvedPath)];
  if (!kind) return response.writeHead(404).end("Not found");
  try {
    const data = await readFile(resolvedPath);
    // charset only makes sense in text; in a binary font it is noise.
    const headers = {
      "Content-Type":
        kind.startsWith("text/") || kind.endsWith("javascript")
          ? `${kind}; charset=utf-8`
          : kind,
    };
    // Visual apps run inside a sandboxed iframe and have no network access in
    // phase 1. The header is the enforcement; the app files carry the same CSP
    // meta for development mode, where Vite serves the public folder.
    if (requestPath.startsWith("/apps/")) {
      const appId = requestPath.split("/")[2] ?? "";
      if (appId && appStore?.isSuspended?.(appId)) {
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return response.end("Not found");
      }
      headers["Content-Security-Policy"] =
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
      headers["X-Content-Type-Options"] = "nosniff";
      headers["Referrer-Policy"] = "no-referrer";
      headers["Permissions-Policy"] =
        "camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), clipboard-write=()";
      headers["Cache-Control"] = "no-cache";
    }
    response.writeHead(200, headers);
    response.end(data);
  } catch {
    response.writeHead(404).end("Not found");
  }
};

/** Closes the connection saying why, so the client can show the reason. */
function reject(socket, reason) {
  send(socket, {
    type: "incompatible",
    message: reason,
    protocol: PROTOCOL,
    version: VERSION,
    minimumVersion: MIN_CLIENT_VERSION,
  });
  setTimeout(() => {
    try {
      socket.close(4001, "incompatible");
    } catch {
      /* already closed */
    }
  }, 50);
}

/** The pre-2.10 client identifies itself with `?wire=en`. */
function isLegacyWire(request) {
  if (!request) return false;
  try {
    return (
      new URL(request.url ?? "/", "http://local").searchParams.get("wire") ===
      "en"
    );
  } catch {
    return false;
  }
}

async function handleConnection(socket, request) {
  socket.id = randomUUID();
  socket.legacyWire = isLegacyWire(request);
  socket.ip = request ? requestIp(request) : "?";
  const blocked = await bans.active(socket.ip);
  if (blocked) {
    log.warning("conexao", "blocked IP", { id: socket.id, ip: socket.ip });
    send(socket, {
      type: "vertice",
      protocol: socket.legacyWire ? 1 : PROTOCOL,
      version: VERSION,
      minimumVersion: MIN_CLIENT_VERSION,
      ...(socket.legacyWire
        ? { wire: "en", protocolo: 1, versao: VERSION }
        : {}),
    });
    send(socket, {
      type: "banido",
      motivo: blocked.motivo,
      expiraEm: blocked.expiraEm,
    });
    socket.close(4003, "banido");
    return;
  }
  socket.hostMachine = isHostMachine(request);
  log.info("conexao", "connection opened", { id: socket.id, ip: socket.ip });
  socket.lastSignal = Date.now();
  // The protocol pong is automatic in any browser, including
  // clients from older versions. Requiring an application-level response
  // would disconnect exactly those who do not yet have the new code.
  socket.on("pong", () => {
    socket.lastSignal = Date.now();
  });
  socket.presence = {
    muted: true,
    screenSharing: false,
    deafened: false,
    camera: false,
  };
  socket.status = "online";
  sockets.set(socket.id, socket);
  socket.on("error", (error) => console.error("Socket error:", error.message));
  // First message, always: it proves that the other side is a
  // Vértice server, and not some random site that answered the connection.
  send(socket, {
    type: "vertice",
    protocol: socket.legacyWire ? 1 : PROTOCOL,
    version: VERSION,
    minimumVersion: MIN_CLIENT_VERSION,
    // The pre-2.10 desktop checks `protocolo`/`versao` even before it has
    // identified itself. New clients ignore the aliases.
    protocolo: 1,
    versao: VERSION,
    ...(socket.legacyWire ? { wire: "en" } : {}),
  });

  socket.on("message", async (raw) => {
    socket.lastSignal = Date.now();
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return send(socket, { type: "error", message: "Mensagem inválida." });
    }
    if (
      message.type === "cliente" ||
      message.protocolo !== undefined ||
      message.versao !== undefined
    ) {
      // The pre-2.10 client uses the English wire but still spells the
      // introduction in Portuguese. The desktop pre-check also sends it
      // before the query marker exists, so recognise it on any connection.
      socket.legacyWire = true;
      message.type = "client";
      if (message.protocolo !== undefined) message.protocol = message.protocolo;
      if (message.versao !== undefined) message.version = message.versao;
    }
    // A malformed message must not take down the whole server.
    try {
      // Tag bans are checked before the accounts module opens the session, so a banned
      // login never receives an authenticated state.
      if (message.type === "login" || message.type === "register") {
        if (
          await rejectBannedTag(
            socket,
            text(message.username, 20).toLowerCase(),
          )
        )
          return;
      } else if (message.type === "guest") {
        if (await rejectBannedTag(socket, text(message.guestName, 20))) return;
      }
      if (!socket.presented) {
        if (message.type !== "client")
          return reject(
            socket,
            "Este servidor precisa de um cliente Vértice atualizado.",
          );
        const acceptedProtocol = socket.legacyWire ? 1 : PROTOCOL;
        if (message.protocol !== acceptedProtocol)
          return reject(
            socket,
            `Cliente na versão ${message.version ?? "desconhecida"} (protocolo ${message.protocol}) ` +
              `e servidor na ${VERSION} (protocolo ${acceptedProtocol}). Atualize o aplicativo.`,
          );
        // The legacy connection exists only to let the old client reach the
        // update feed. It is not subject to the new minimum-version gate.
        if (
          !socket.legacyWire &&
          !versionAtLeast(message.version, MIN_CLIENT_VERSION)
        )
          return reject(
            socket,
            `Cliente na versão ${message.version ?? "desconhecida"}; ` +
              `a versão mínima é ${MIN_CLIENT_VERSION}. Atualize o aplicativo.`,
          );
        socket.presented = true;
        socket.features = Array.isArray(message.features)
          ? message.features.map(String)
          : [];
        log.info("conexao", "client introduced", {
          id: socket.id,
          versao: message.version,
          protocolo: message.protocol,
        });
        // The client gets its seat token and the login configuration here. The
        // room list waits for the identity: before that the permissions cannot be
        // resolved, and sending the complete list would show (and leak) rooms the
        // person cannot access.
        socket.token = randomUUID();
        send(socket, { type: "session", id: socket.id, token: socket.token });
        send(socket, { type: "ice-config", servers: await getIceServers() });
        // The client needs to know how to log in: local mode (in-memory accounts,
        // no roles), server mode (JWT, Google, guest) and the limits.
        send(socket, {
          type: "auth-config",
          ...(accounts?.capabilities ?? {
            mode: "local",
            vpn: false,
            registration: "open",
            minPassword: 4,
            roles: false,
            guests: true,
            google: false,
            accessExpiryMs: 0,
            refreshExpiryMs: 0,
          }),
        });
        if (appStore) send(socket, appCatalogMessage());
        return;
      }
      // Route coverage: every known message has a policy; anything not
      // in the matrix is refused before reaching any module.
      const decision = authorizeMessage(socket, message, { accounts });
      if (decision.negado) {
        // Roles and members have their own error: the management screen shows
        // the reason in the panel, not as a loose warning.
        if (
          String(message.type).startsWith("role:") ||
          String(message.type).startsWith("member:")
        )
          return send(socket, {
            type: "account:error",
            message: decision.mensagem,
            errorCode: "permissao",
            origin: message.type,
          });
        return send(socket, { type: "error", message: decision.mensagem });
      }
      if (message.type === "login:central") {
        await handleCentralLogin(socket, message);
        return;
      }
      if (accounts && (await accounts.onMessage(socket, message))) {
        if (
          [
            "register",
            "login",
            "guest",
            "authenticate",
            "renew",
            "login:google",
          ].includes(message.type)
        ) {
          syncMemberIdentity(socket);
          if (await rejectBannedTag(socket)) return;
        }
        return;
      }
      await handleClientMessage(socket, message);
    } catch (error) {
      console.error("Message rejected:", error);
      send(socket, { type: "error", message: "Não entendi essa mensagem." });
    }
  });
  socket.on("close", () => {
    log.info(
      "conexao",
      `connection closed${socket.name ? `: ${socket.name}` : ""}`,
      {
        id: socket.id,
        ip: socket.ip,
      },
    );
    sockets.delete(socket.id);
    chat?.onDisconnect(socket);
    accounts?.onDisconnect(socket);
    // Offline is also a list change — including for someone who was only
    // reading a channel and has no voice room.
    void announcePeople();
    // Holds the seat: whoever drops and comes back right away resumes the same identity.
    if (socket.name && socket.roomCode) {
      const token = socket.token;
      const session = {
        token,
        id: socket.id,
        name: socket.name,
        user: socket.user,
        presence: socket.presence,
        status: socket.status,
        avatar: socket.avatar ?? null,
        avatarMime: socket.avatarMime ?? null,
        roomCode: socket.roomCode,
        sid: socket.sid ?? null,
        conta: socket.conta ?? null,
        // The list of who can see the channel stays open after the drop.
        peopleRooms: socket.peopleRooms ?? null,
        receivesServerPeople: Boolean(socket.receivesServerPeople),
        serverMuted: Boolean(socket.serverMuted),
        serverDeafened: Boolean(socket.serverDeafened),
      };
      session.timer = setTimeout(() => closeSession(token), resumeTime);
      sessionList.set(token, session);
      return;
    }
    leaveRoom(socket);
  });
}

async function handleClientMessage(socket, message) {
  {
    // Response to the heartbeat: requires no identity and does nothing else.
    if (message.type === "pong") return;
    // Echo for the latency meter: returns the client's timestamp without touching
    // it. The client is the one measuring, because only it knows when it sent — clocks
    // from different machines are not comparable. This comes before the name
    // requirement: measurement starts at the handshake, and the error became the "Enter
    // a name" notice on every app launch.
    if (message.type === "echo")
      return send(socket, { type: "echo", t: message.t });

    if (message.type === "resume") {
      const session = sessionList.get(text(message.token, 64));
      const room = session && rooms.get(session.roomCode);
      const member = room?.members.get(session.id);
      if (!session || !member) return send(socket, { type: "resume-failed" });

      clearTimeout(session.timer);
      sessionList.delete(session.token);
      // Resumes the old identity: for others, nothing happened.
      sockets.delete(socket.id);
      socket.id = session.id;
      socket.name = session.name;
      socket.user = session.user;
      socket.presence = session.presence;
      socket.status = wireStatus(session.status);
      socket.avatar = session.avatar ?? null;
      socket.avatarMime = session.avatarMime ?? null;
      socket.roomCode = session.roomCode;
      // The account session remains the same: the JWT for HTTP routes points
      // to this socket again.
      socket.sid = session.sid ?? null;
      socket.conta = session.conta ?? null;
      socket.peopleRooms = session.peopleRooms ?? null;
      socket.receivesServerPeople = Boolean(session.receivesServerPeople);
      socket.serverMuted = Boolean(session.serverMuted);
      socket.serverDeafened = Boolean(session.serverDeafened);
      socket.token = randomUUID();
      if (await rejectBannedTag(socket)) return;
      sockets.set(socket.id, socket);
      member.socket = socket;
      await accounts?.onResume(socket);
      const sessionProfile = sessionProfileOf(socket);
      send(socket, {
        type: "resumed",
        id: socket.id,
        token: socket.token,
        userName: socket.name,
        account: Boolean(socket.user),
        ...(sessionProfile ? { profile: wireProfile(sessionProfile) } : {}),
        room: {
          code: room.code,
          roomName: room.name,
          description: room.description,
          icon: room.icon,
          kind: room.tipo === "texto" ? "text" : "voice",
          protected: Boolean(room.senha),
          canChat: canInRoomFor(socket, "conversar", room.code),
          canAttach: canInRoomFor(socket, "anexar_arquivos", room.code),
          canReadHistory: canInRoomFor(socket, "ler_historico", room.code),
          canSpeak: canInRoomFor(socket, "falar", room.code),
          canCamera: canInRoomFor(socket, "ligar_camera", room.code),
          canShareScreen: canInRoomFor(socket, "compartilhar_tela", room.code),
          canUseEffects: canInRoomFor(socket, "usar_efeitos", room.code),
          canUseApps: canInRoomFor(socket, "usar_apps", room.code),
          canDeleteMessages: canDeleteMessages(socket, room.code),
          canPin: canPinMessages(socket, room.code),
          manage: canManageRoom(socket, room),
        },
        peers: roomSnapshot(room, socket),
      });
      apps?.onRoomJoined(socket, room);
      send(socket, {
        type: "moderation:state",
        muted: Boolean(socket.serverMuted),
        deafened: Boolean(socket.serverDeafened),
      });
      send(socket, { type: "rooms", rooms: roomList(socket) });
      // Back: the account is online again for those viewing the list.
      void announcePeople();
      sendGroups(socket);
      return;
    }
    if (message.type === "register" || message.type === "login") {
      const username = text(message.username, 20).toLowerCase();
      const password = String(message.password ?? "");
      if (!/^[a-z0-9_.-]{3,20}$/.test(username) || password.length < 4)
        return send(socket, {
          type: "auth-error",
          message:
            "Use um nome de 3 a 20 caracteres e senha com 4 ou mais caracteres.",
        });
      const existing = users.get(username);
      if (message.type === "register" && existing)
        return send(socket, {
          type: "auth-error",
          message: "Essa conta já existe nesta instância.",
        });
      if (
        message.type === "login" &&
        (!existing || !localPasswordMatches(existing, password))
      ) {
        log.warning("conta", `login refused: ${username}`, { ip: socket.ip });
        return send(socket, {
          type: "auth-error",
          message: "Nome ou senha incorretos.",
        });
      }
      // A successful login of an account created before persistence migrates
      // the plain password to a salted hash.
      const migrated = Boolean(
        existing && !existing.senhaChave && existing.password === password,
      );
      if (migrated) {
        delete existing.password;
        Object.assign(existing, localPasswordHash(password));
      }
      const user = existing || {
        id: randomUUID(),
        username,
        ...localPasswordHash(password),
        // An in-memory account also has a nick and a deadline: local mode is the desktop
        // app, and the Account tab must behave the same in both modes.
        exibicao: null,
        avatar: null,
        avatarMime: null,
        idioma: null,
        usuarioTrocadoEm: null,
        criadaEm: Date.now(),
      };
      if (!existing) users.set(username, user);
      // Identity before any await: a message sent next (a room creation, for
      // example) must already see the name instead of hitting the name gate.
      socket.user = user;
      socket.name = localAccountVisibleName(user);
      syncMemberIdentity(socket);
      if (!existing || migrated) await saveLocalUsers();
      log.info(
        "conta",
        `${message.type === "register" ? "account created" : "login"}: ${username}`,
        {
          ip: socket.ip,
        },
      );
      send(socket, {
        type: "authenticated",
        userName: socket.name,
        account: true,
        profile: wireProfile(localProfile(user, socket.hostMachine)),
      });
      send(socket, { type: "rooms", rooms: roomList(socket) });
      sendGroups(socket);
      return;
    }
    if (message.type === "guest") {
      const name = text(message.guestName, 20);
      if (name.length < 2)
        return send(socket, {
          type: "auth-error",
          message: "Informe um nome temporário com pelo menos 2 caracteres.",
        });
      socket.user = null;
      socket.name = name;
      syncMemberIdentity(socket);
      log.info("conta", `guest joined: ${name}`, { ip: socket.ip });
      send(socket, {
        type: "authenticated",
        userName: name,
        account: false,
        profile: wireProfile(guestProfileOf(socket)),
      });
      send(socket, { type: "rooms", rooms: roomList(socket) });
      sendGroups(socket);
      return;
    }
    // From here down everything requires identity: without it, anonymous members
    // entered, whom others saw as "undefined".
    if (!socket.name)
      return send(socket, {
        type: "error",
        message: "Entre com um nome antes de usar as salas.",
      });
    // Logout: without this the socket kept the old name even after the
    // client cleared the session, and the person kept appearing in the list.
    if (message.type === "logout") {
      leaveRoom(socket);
      socket.name = null;
      socket.user = null;
      send(socket, { type: "logged-out" });
      announceRooms();
      void announcePeople();
      return;
    }
    if (message.type === "account:central:unlink") {
      if (accounts && socket.conta?.id) {
        const profile = await accounts.unlinkCentral(socket.conta.id);
        socket.conta = profile;
        send(socket, {
          type: "account:profile",
          profile: wireProfile(profile),
        });
      } else if (socket.user) {
        delete socket.user.central;
        await saveLocalUsers();
        send(socket, {
          type: "account:profile",
          profile: wireProfile(localProfile(socket.user, socket.hostMachine)),
        });
      }
      return;
    }
    // In-memory account identity. In server mode the accounts module answers these
    // two before the message reaches here.
    if (
      message.type === "account:display" ||
      message.type === "account:username"
    ) {
      const user = socket.user;
      if (!user)
        return identityError(
          socket,
          message.type,
          "Entre com uma conta para mudar seus dados.",
          "credencial",
        );
      if (message.type === "account:display") {
        const displayName = cleanDisplayName(message.displayName);
        if (!displayName)
          return identityError(
            socket,
            message.type,
            "O nome de exibição vai de 2 a 20 caracteres: letras, números, espaço, ponto, hífen ou sublinhado.",
          );
        const key = displayName.toLowerCase();
        const busy = [...users.values()].some(
          (other) =>
            other !== user &&
            (other.username === key ||
              (other.exibicao ?? "").toLowerCase() === key),
        );
        if (busy)
          return identityError(
            socket,
            message.type,
            "Já existe alguém com esse nome.",
            "conflito",
          );
        user.exibicao = displayName;
        log.info("conta", `display name: ${user.username} → ${displayName}`);
        await applyLocalName(user);
        return;
      }
      const nextAt = nextUsernameChange(
        { usuario_trocado_em: user.usuarioTrocadoEm, criada_em: user.criadaEm },
        { days: usernameChangeDays, now: Date.now() },
      );
      if (nextAt)
        return identityError(
          socket,
          message.type,
          `O nome de usuário muda a cada ${usernameChangeDays} dias. ` +
            `Faltam ${daysUntil(nextAt)} dia(s).`,
          "espera",
        );
      const username = text(message.username, 20).toLowerCase();
      if (!/^[a-z0-9_.-]{3,20}$/.test(username))
        return identityError(
          socket,
          message.type,
          "Use um nome de 3 a 20 caracteres, com letras, números, ponto, hífen ou sublinhado.",
        );
      if (username === user.username)
        return identityError(
          socket,
          message.type,
          "Esse já é o seu nome de usuário.",
        );
      // The current password, as in server mode: an open socket is not enough.
      // A centrally linked account authenticates through the provider, so the
      // local password is not required to edit its own data here.
      if (!user.central && !localPasswordMatches(user, message.password))
        return identityError(
          socket,
          message.type,
          "Senha incorreta.",
          "credencial",
        );
      if (users.has(username))
        return identityError(
          socket,
          message.type,
          "Essa conta já existe nesta instância.",
          "conflito",
        );
      const sameNick = [...users.values()].some(
        (other) =>
          other !== user && (other.exibicao ?? "").toLowerCase() === username,
      );
      if (sameNick)
        return identityError(
          socket,
          message.type,
          "Alguém usa esse nome como exibição. Escolha outro.",
          "conflito",
        );
      users.delete(user.username);
      user.username = username;
      users.set(username, user);
      user.usuarioTrocadoEm = Date.now();
      log.info("conta", `login changed to ${username}`, { ip: socket.ip });
      await applyLocalName(user);
      return;
    }
    if (message.type === "account:language") {
      const user = socket.user;
      if (!user)
        return identityError(
          socket,
          message.type,
          "Entre com uma conta para mudar seus dados.",
          "credencial",
        );
      const language = normalizeLanguage(message.language);
      if (!language)
        return identityError(socket, message.type, "Idioma inválido.");
      user.idioma = language;
      await applyLocalName(user);
      return;
    }
    if (typeof message.type === "string" && message.type.startsWith("chat:")) {
      if (!chat)
        return send(socket, {
          type: "chat:error",
          message: "O chat não está disponível neste servidor.",
        });
      // Only the type and room: the content of the messages does not go into the log.
      log.info("chat", message.type, {
        sala: socket.roomCode,
        autor: socket.name,
      });
      return void chat.onMessage(socket, message);
    }
    if (
      typeof message.type === "string" &&
      message.type.startsWith("effect:")
    ) {
      if (!effects)
        return send(socket, {
          type: "error",
          message: "Os efeitos não estão disponíveis neste servidor.",
        });
      return void effects.onMessage(socket, message).catch((error) => {
        console.error("[efeitos]", error);
        send(socket, {
          type: "error",
          message: "Os efeitos falharam; tente de novo.",
        });
      });
    }
    if (typeof message.type === "string" && message.type.startsWith("app:")) {
      if (!apps) return send(socket, { type: "app:error", code: "disabled" });
      if (message.type === "app:start") {
        const appId = String(message.appId ?? "").trim();
        if (
          appId &&
          !findBuiltinApp(appId) &&
          !appStore?.findPublic(appId) &&
          !officialApps?.findApp(appId)
        ) {
          await officialApps?.ensureApp(appId).catch(() => null);
        }
      }
      return apps.onMessage(socket, message, rooms.get(socket.roomCode));
    }
    if (message.type === "create-room") return createRoom(socket, message);
    if (message.type === "join-room")
      return joinRoom(socket, message.code, message.password);
    if (message.type === "room:permissions")
      return sendRoomPermissions(socket, message.code);
    if (message.type === "room:permission")
      return setRoomPermission(socket, message);
    if (message.type === "room:inherit")
      return setRoomInheritance(socket, message);
    if (message.type === "room:group:permissions")
      return sendGroupPermissions(socket, message);
    if (message.type === "room:group:permission")
      return setGroupPermission(socket, message);
    if (message.type === "room:delete") return deleteRoom(socket, message);
    if (message.type === "room:network:set")
      return setRoomNetwork(socket, message);
    if (message.type === "room:network:join")
      return joinRoomNetwork(socket, message);
    if (message.type === "room:network:status")
      return updateNetworkConnection(socket, message);
    if (message.type === "room:open") return openTextRoom(socket, message);
    if (message.type === "room:groups") return sendGroups(socket);
    if (message.type === "room:groups:save") return setGroups(socket, message);
    if (message.type === "room:people") return sendPeople(socket, message);
    if (message.type === "server:people") return sendServerPeople(socket);
    // Commands from bots that write to the channel — composer autocomplete. This is not
    // a permission check: anyone who can see the room can see its commands.
    if (message.type === "room:commands") {
      const code = text(message.code, 8).toUpperCase();
      const room = rooms.get(code);
      if (!room || !canInRoomFor(socket, "acessar", room.code))
        return send(socket, { type: "room:commands", code, bots: [] });
      const list = (await bots?.roomCommands?.(code)) ?? [];
      return send(socket, {
        type: "room:commands",
        code,
        bots: list.map((bot) => ({
          id: bot.id,
          userName: bot.usuario,
          displayName: bot.exibicao,
          prefix: bot.prefixo ?? bot.prefix ?? null,
          commands: (bot.comandos ?? []).map((command) => ({
            commandName: command.nome,
            ...(command.descricao ? { description: command.descricao } : {}),
          })),
        })),
      });
    }
    // Clicking a button on a bot card becomes the `interaction.created` event in its
    // program. Only room members can click, and only a button the bot announced.
    if (message.type === "bot:action") {
      const code = text(message.room, 8).toUpperCase();
      const target = String(message.bot ?? "").replace(/^bot:/, "");
      const action = String(message.action ?? "");
      const respond = (ok, error) =>
        send(socket, {
          type: "bot:action:result",
          bot: target,
          room: code,
          action,
          ok,
          ...(error ? { error } : {}),
        });
      const room = rooms.get(code);
      if (!socket.name) return respond(false, "Entre com um nome antes.");
      if (!room) return respond(false, "Sala não encontrada.");
      if (socket.roomCode !== room.code)
        return respond(false, "Você não está nesta sala.");
      if (!canInRoomFor(socket, "acessar", room.code))
        return respond(false, "Você não tem acesso a esta sala.");
      if (!canInRoomFor(socket, "usar_bots", room.code))
        return respond(false, "Você não pode usar os bots nesta sala.");
      if (!room.members.has(`bot:${target}`))
        return respond(false, "O bot não está nesta sala.");
      if (!canClickBot(socket))
        return respond(false, "Calma: muitos cliques seguidos.");
      if (!bots?.trigger) return respond(false, "Os bots estão desligados.");
      const result = bots.trigger(target, {
        action: action,
        sala: room.code,
        autor: { id: socket.conta?.id ?? null, nome: socket.name },
      });
      if (!result?.ok)
        return respond(false, result?.erro ?? "O bot não respondeu.");
      log.info(
        "bot",
        `${socket.name} usou "${action}" do bot ${target} em ${code}`,
        {
          sala: code,
          bot: target,
        },
      );
      return respond(true);
    }
    if (message.type === "presence") {
      const code = socket.roomCode;
      const asked = {
        muted: Boolean(message.muted),
        screenSharing: Boolean(message.screenSharing),
        deafened: Boolean(message.deafened),
        camera: Boolean(message.camera),
      };
      // A room can deny speaking, camera or screen. The announced state is the effective
      // one: the client may keep its own toggle, but the room does not see or hear it.
      syncModeration(socket);
      socket.presence = {
        muted:
          asked.muted ||
          Boolean(socket.serverMuted) ||
          !canInRoomFor(socket, "falar", code),
        screenSharing:
          asked.screenSharing &&
          canInRoomFor(socket, "compartilhar_tela", code),
        deafened: asked.deafened || Boolean(socket.serverDeafened),
        camera: asked.camera && canInRoomFor(socket, "ligar_camera", code),
      };
      if (code && !canInRoomFor(socket, "falar", code) && !asked.muted)
        send(socket, {
          type: "room:error",
          code,
          message: "Você não pode falar nesta sala.",
        });
      updateMember(socket, {
        ...socket.presence,
        name: socket.name,
      });
      // The sidebar shows the status of each participant in all rooms.
      announceRooms();
      return;
    }
    if (message.type === "status") {
      const list = ["online", "away", "busy", "invisible"];
      socket.status = list.includes(message.status) ? message.status : "online";
      if (socket.roomCode) updateMember(socket, { status: socket.status });
      announceRooms();
      void announcePeople();
      return;
    }
    if (message.type === "signal") {
      // Outside a room `roomCode` is null on both sides, and `null === null` allowed any
      // socket to inject signaling into any other.
      if (!socket.roomCode) return;
      const destination = text(message.to, 64);
      // The bot is not in the real socket map: the bot module responds through its virtual
      // socket, which is a room member like anyone else.
      const target = sockets.get(destination) ?? bots?.socketOf(destination);
      if (target && target.roomCode === socket.roomCode)
        send(target, {
          type: "signal",
          from: socket.id,
          signal: message.signal,
        });
      return;
    }
    if (message.type === "shake") return getAttention(socket, message);
    if (message.type === "move:member") return moveMember(socket, message);
    if (message.type === "moderation:user")
      return void moderateUser(socket, message);
    if (message.type === "leave-room") return leaveRoom(socket);
  }
}

// Minimum interval between two "calls for attention" from the same participant: without this
// one client could make others' screens shake nonstop.
const SHAKE_WAIT_MS = 3000;

function getAttention(socket, message) {
  if (!socket.roomCode) return;
  const now = Date.now();
  if (now - (socket.lastShake ?? 0) < SHAKE_WAIT_MS) return;
  socket.lastShake = now;

  const notice = { type: "shake", from: socket.id };
  const destination = text(message.to, 64);
  if (destination) {
    const target = sockets.get(destination);
    if (target && target.roomCode === socket.roomCode) send(target, notice);
    return;
  }
  // No recipient: everyone in the room, except the caller.
  for (const other of sockets.values())
    if (other !== socket && other.roomCode === socket.roomCode)
      send(other, notice);
}

export function createVerticeServer() {
  const secure = Boolean(process.env.HTTPS_KEY && process.env.HTTPS_CERT);
  const server = secure
    ? https.createServer(
        {
          key: readFileSync(process.env.HTTPS_KEY),
          cert: readFileSync(process.env.HTTPS_CERT),
        },
        requestHandler,
      )
    : http.createServer(requestHandler);
  // Chat files go over HTTP; only small messages pass here. The ws default (100 MiB)
  // let anyone fill the server's memory.
  const websocket = new WebSocketServer({
    noServer: true,
    maxPayload: 1024 * 1024,
  });
  websocket.on("connection", (socket, request) =>
    handleConnection(socket, request),
  );
  // The `upgrade` is routed by path: `/bots/gateway` belongs to the bots module, the
  // rest is the usual signaling. With `{ server }`, ws would handle everything and the
  // gateway would never see its own.
  server.on("upgrade", (request, socket, head) => {
    if (bots && bots.onUpgrade(request, socket, head)) return;
    websocket.handleUpgrade(request, socket, head, (ws) =>
      websocket.emit("connection", ws, request),
    );
  });
  // ws re-emits the HTTP server errors here. Without a listener, an EADDRINUSE became an
  // exception before `startVerticeServer` chose another port — the fallback never worked.
  // The server's own listener handles it.
  websocket.on("error", () => {});

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const client of websocket.clients) {
      if (client.readyState !== 1) continue;
      // Three unanswered pings: the connection is dead, not just quiet.
      if (now - (client.lastSignal || now) > pingInterval * 3) {
        client.terminate();
        continue;
      }
      try {
        client.ping();
      } catch {
        /* socket fechando */
      }
      // In addition to the protocol ping, a real message: there are proxies that only count
      // data frames for idle time.
      send(client, { type: "ping" });
    }
  }, pingInterval);
  websocket.on("close", () => clearInterval(heartbeat));

  return { server, websocket, protocol: secure ? "https" : "http", heartbeat };
}

/**
 * The panel only starts with a port AND password; without a password, it warns and
 * continues without it.
 */
async function startAdmin() {
  const port = process.env.VERTICE_ADMIN_PORT;
  if (!port) return null;
  if (!process.env.VERTICE_ADMIN_SENHA) {
    log.error(
      "admin",
      "VERTICE_ADMIN_PORT set without VERTICE_ADMIN_SENHA: panel disabled",
    );
    return null;
  }
  const updateUrl = String(process.env.VERTICE_UPDATE_URL ?? "").trim();
  const updateToken = String(process.env.VERTICE_UPDATE_TOKEN ?? "").trim();
  const admin = createAdmin({
    log: log,
    version: VERSION,
    onThemeChange: () => broadcastToClients({ type: "themes:changed" }),
    // Watchtower sidecar: the panel only talks to it on the internal network.
    // Without both values the button reports that updates are not configured.
    update:
      updateUrl && updateToken ? { url: updateUrl, token: updateToken } : null,
    // Fallback when the updater does not expose /v1/check: compare the running
    // server version with the latest published release.
    latestVersion: async () => {
      if (!releaseFeed) return null;
      const data = await releaseFeed.get();
      const versions = (data?.releases ?? [])
        .map((item) => String(item?.tag_name ?? "").trim().replace(/^v/i, ""))
        .filter((value) => compareVersions(value, "0.0.0") !== null);
      if (!versions.length) return null;
      versions.sort((a, b) => compareVersions(b, a));
      return versions[0];
    },
    activeRooms: () =>
      [...rooms.values()].filter((room) => room.members.size > 0).length,
    themes: themeStore,
    bans,
    accounts,
    // The Bots tab only appears when the module is open; rooms feed the form.
    bots,
    // Bots reuse the account avatar bucket/disk: the URL is served by the main
    // server for clients and by the panel itself for the first-column preview.
    avatarStorage,
    avatarMaxMb: Number(process.env.VERTICE_AVATAR_MAX_MB ?? 0),
    // Name and image shown in the desktop rail, editable in the Server tab.
    identity: serverIdentity,
    rooms: () =>
      [...rooms.values()].map((room) => ({
        code: room.code,
        name: room.name,
        tipo: room.tipo ?? "voz",
      })),
    password: process.env.VERTICE_ADMIN_SENHA,
    allowedHosts: String(process.env.VERTICE_ADMIN_HOSTS ?? "")
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean),
  });
  try {
    const { porta: openPort } = await admin.open({
      porta: Number(port),
      host: process.env.VERTICE_ADMIN_HOST || "127.0.0.1",
    });
    admin.port = openPort;
    return admin;
  } catch (cause) {
    log.error("admin", `panel did not start: ${cause.message}`);
    return null;
  }
}

async function startDeveloperPanel() {
  const port = process.env.VERTICE_DEVELOPER_PORT;
  if (!port) return null;
  if (!accounts || !appStore || !developerStore) {
    log.warning(
      "developer",
      "developer panel requires server/deploy mode with accounts; disabled",
    );
    return null;
  }
  const panel = createDeveloperPanel({
    accounts,
    appStore,
    developerStore,
    audit: appAudit,
    log,
    version: VERSION,
    allowedHosts: String(process.env.VERTICE_DEVELOPER_HOSTS ?? "")
      .split(",")
      .map((host) => host.trim())
      .filter(Boolean),
    central: {
      flow: centralFlow,
      hostIdentity,
      serverName:
        serverIdentity?.get?.().name ?? hostIdentity?.name ?? "Vértice",
      baseUrl: () => centralBaseUrl(),
      issuerAllowed: (url) => centralIssuerAllowed(url),
      verifyToken: (token) => verifyCentralToken(token),
    },
    onCatalogChange: ({ action, id }) => {
      if (
        action === "disabled" ||
        action === "removed" ||
        action === "suspended"
      )
        apps?.endByApp(id);
      if (
        action === "published" ||
        action === "updated" ||
        action === "disabled" ||
        action === "enabled" ||
        action === "removed" ||
        action === "suspended" ||
        action === "reactivated" ||
        action === "rated"
      )
        broadcastAppCatalog();
    },
  });
  try {
    const { porta } = await panel.open({
      porta: Number(port),
      host: process.env.VERTICE_DEVELOPER_HOST || "127.0.0.1",
    });
    panel.port = porta;
    return panel;
  } catch (cause) {
    log.error("developer", `panel did not start: ${cause.message}`);
    return null;
  }
}

export async function startVerticeServer({
  port = defaultPort,
  host,
  fallbackToFreePort = false,
  chat: chatOptions,
  auth,
} = {}) {
  const resolvedConfig = accountsConfig(process.env, auth);
  await startLog(chatOptions?.dataDir);
  const appsFolder = join(dataFolder(chatOptions?.dataDir), "apps");
  appAudit = createAppAudit({ folder: appsFolder });
  developerStore = createDeveloperStore({
    folder: appsFolder,
    audit: appAudit,
  });
  appStore = createAppStore({
    folder: appsFolder,
    audit: appAudit,
  });
  officialApps = createOfficialApps({ env: process.env, log });
  await startAccounts({
    dataDir: chatOptions?.dataDir,
    config: resolvedConfig,
  });
  serverIdentity = createServerIdentity({
    folder: dataFolder(chatOptions?.dataDir),
    avatarStorage,
  });
  hostIdentity = createHostIdentity({
    folder: dataFolder(chatOptions?.dataDir),
    name: process.env.VERTICE_NOME || serverIdentity?.get?.().name || "Vértice",
  });
  centralLinks = createCentralLinks({
    folder: dataFolder(chatOptions?.dataDir),
  });
  centralAuthorize = createCentralAuthorize();
  centralFlow = createCentralFlow();
  log.info(
    "servidor",
    `host identity ${hostIdentity.serverId} (${hostIdentity.fingerprint})`,
  );
  themeRoutes = createThemeRoutes({
    themes: themeStore,
    accountThemes,
    official: createOfficialThemes(),
    officialServer: (request) =>
      isOfficialServer(publicServerUrl(request)),
    accounts,
    log,
  });
  homeRoutes = createHomeRoutes({
    home: homeStore,
    accounts,
    // Local/desktop mode has no accounts: the host machine is the owner.
    allowLocal: resolvedConfig.mode === "local" ? isHostMachine : null,
    onChange: () => broadcastToClients({ type: "home:changed" }, "home"),
  });
  appRoutes = createAppRoutes({
    store: appStore,
    accounts,
    allowLocal: resolvedConfig.mode === "local" ? isHostMachine : null,
    officialApps,
    userStorage: appUserStorage,
    isOfficialRequest: (request) => isOfficialServer(publicServerUrl(request)),
    publicUrl: publicServerUrl,
    log,
    onChange: ({ action, id }) => {
      if (action === "disabled" || action === "removed") apps?.endByApp(id);
      if (
        action === "approved" ||
        action === "published" ||
        action === "disabled" ||
        action === "enabled" ||
        action === "removed" ||
        action === "rated"
      )
        broadcastAppCatalog();
    },
  });
  releaseFeed = createReleaseFeed();
  releaseRoutes = createReleaseRoutes(releaseFeed);
  if (resolvedConfig.mode === "local")
    log.info("contas", "local mode: in-memory accounts; roles disabled");
  // Before chat: chat orphan cleanup uses the room list.
  await startRooms(chatOptions);
  await startChat(chatOptions);
  await startBots(chatOptions);
  await startEffects(chatOptions);
  apps = createApps({
    send,
    broadcast,
    canUse: (socket, code) => canInRoomFor(socket, "usar_apps", code),
    canManage: (socket, room) => canManageRoom(socket, room),
    onUsed: (appId) => appStore?.recordAppUsage?.(appId),
    findApp: (id) =>
      appStore?.isSuspended?.(id)
        ? null
        : (findBuiltinApp(id) ??
          appStore?.findPublic(id) ??
          officialApps?.findApp(id) ??
          null),
  });
  const { server, websocket, protocol, heartbeat } = createVerticeServer();
  broadcastToClients = (message, feature = "themes") => {
    for (const client of websocket.clients) {
      if (client.features?.includes(feature)) send(client, message);
    }
  };
  developerPanel = await startDeveloperPanel();
  const admin = await startAdmin();
  return new Promise((resolve, reject) => {
    let retried = false;
    server.on("error", (error) => {
      if (error.code === "EADDRINUSE" && fallbackToFreePort && !retried) {
        retried = true;
        console.warn(`Port ${port} is busy; choosing a free port.`);
        server.listen(0, host);
        return;
      }
      reject(error);
    });
    server.on("listening", () => {
      const address = server.address();
      const activePort = typeof address === "object" ? address.port : port;
      resolve({
        server,
        websocket,
        protocol,
        // The panel, when open: `painel.port` says where (useful in tests and in the
        // packaged app).
        painel: admin,
        developer: developerPanel,
        themes: themeStore,
        accountThemes,
        notifyThemeChange: () => broadcastToClients({ type: "themes:changed" }),
        port: activePort,
        url: `${protocol}://localhost:${activePort}`,
        close: () =>
          new Promise((done) => {
            clearInterval(heartbeat);
            admin?.close();
            for (const client of websocket.clients) client.terminate();
            websocket.close(() =>
              server.close(async () => {
                await accounts?.close();
                accounts = null;
                await roomsDb?.close();
                roomsDb = null;
                await chat?.close();
                chat = null;
                await effects?.close();
                effects = null;
                await bots?.close();
                bots = null;
                await developerPanel?.close();
                developerPanel = null;
                apps = null;
                appStore = null;
                appRoutes = null;
                appAudit = null;
                developerStore = null;
                developerPanel = null;
                officialApps = null;
                clearInterval(logPruning);
                await log.flush();
                await panelPersistence?.close();
                panelPersistence = null;
                done();
              }),
            );
          }),
      });
    });
    server.listen(port, host);
  });
}

const executedDirectly =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

// An unexpected error cannot bring down the entire room: log it and continue.
function protectProcess() {
  process.on("uncaughtException", (error) =>
    console.error("Unhandled error:", error),
  );
  process.on("unhandledRejection", (error) =>
    console.error("Unhandled rejection:", error),
  );
  // `docker stop` sends SIGTERM: flush whatever is still in the log queue.
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      log.flush().finally(() => process.exit(0));
    });
}

if (executedDirectly) {
  protectProcess();
  startVerticeServer({ fallbackToFreePort: false })
    .then(({ url }) => console.log(`Vértice at ${url}`))
    .catch((error) => {
      console.error(`Could not start the server: ${error.message}`);
      process.exitCode = 1;
    });
}
