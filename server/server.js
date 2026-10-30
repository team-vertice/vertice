import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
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
import { configuracaoDeContas } from "./config/accounts.js";
import { instanceLanguage } from "./config/language.js";
import {
  daysUntil,
  cleanDisplayName,
  nextUsernameChange,
} from "./accounts/identity.js";
import { createAdmin } from "./admin/admin.js";
import { createInstallers } from "./admin/installers.js";
import { openPersistence } from "./admin/persistence.js";
import { createLog } from "./admin/log.js";
import { createDiskStorage } from "./chat/storage.js";
import { createS3Storage } from "./chat/storage-s3.js";
import { createPreviewFetcher } from "./chat/preview.js";
import { botChannel, canJoinVoice } from "./bots/contract.js";
import { createBots } from "./bots/index.js";
import { resolveSecret } from "./accounts/index.js";
import { createRoomPersistence } from "./rooms/persistence.js";
import { readSavedLayout, cleanLayout } from "./rooms/groups.js";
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
const TTL_DA_CLOUDFLARE = Number(process.env.CLOUDFLARE_TURN_TTL || 86400);
const BASE_DA_CLOUDFLARE =
  process.env.CLOUDFLARE_TURN_BASE || "https://rtc.live.cloudflare.com/v1";
let credencialDaCloudflare = null;

/**
 * Port 53 comes back in Cloudflare's response, but browsers block it: the
 * URL waits until it times out. Removing it avoids candidates that only
 * delay the connection.
 */
function semPortasBloqueadas(servidores) {
  return servidores.map((server) => {
    const urls = []
      .concat(server.urls ?? [])
      .filter((url) => !/:53(\?|$)/.test(String(url)));
    return { ...server, urls };
  });
}

async function turnDaCloudflare() {
  const key = process.env.CLOUDFLARE_TURN_KEY_ID;
  const token = process.env.CLOUDFLARE_TURN_API_TOKEN;
  // Either one alone is not enough; requiring both avoids a call that is
  // rejected before it starts.
  if (!key || !token) return null;

  if (credencialDaCloudflare && Date.now() < credencialDaCloudflare.vence)
    return credencialDaCloudflare.servidores;

  const resposta = await fetch(
    `${BASE_DA_CLOUDFLARE}/turn/keys/${key}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl: TTL_DA_CLOUDFLARE }),
    },
  );
  if (!resposta.ok)
    throw new Error(
      `a Cloudflare recusou o pedido de credenciais (HTTP ${resposta.status})`,
    );

  // The response comes wrapped: { iceServers: [...] }. Returning the whole
  // wrapper would hand the browser an object where it expects a list.
  const body = await resposta.json();
  const servidores = Array.isArray(body?.iceServers)
    ? body.iceServers
    : body?.iceServers
      ? [body.iceServers]
      : null;
  if (!servidores?.length)
    throw new Error("a Cloudflare respondeu sem servidores de ICE");

  const cleanValues = semPortasBloqueadas(servidores);
  // Renew before expiry: a credential that expires mid-call drops the
  // stream.
  credencialDaCloudflare = {
    servidores: cleanValues,
    vence: Date.now() + Math.max(TTL_DA_CLOUDFLARE - 300, 60) * 1000,
  };
  return cleanValues;
}

/**
 * Precedence order: Cloudflare (when configured), then an explicit list
 * in ICE_SERVERS_JSON, then a dedicated TURN, and finally STUN only.
 *
 * No path may return empty: without an ICE list the browser does not even
 * try to connect.
 */
export async function getIceServers() {
  try {
    const cloudflare = await turnDaCloudflare();
    if (cloudflare) return cloudflare;
  } catch (erro) {
    // Failing here must not break the call: we move on to the other options.
    console.warn(`Cloudflare TURN unavailable: ${erro.message}`);
  }

  if (process.env.ICE_SERVERS_JSON) {
    try {
      const parsed = JSON.parse(process.env.ICE_SERVERS_JSON);
      if (Array.isArray(parsed) && parsed.length) return parsed;
      console.warn(
        "ICE_SERVERS_JSON must be a non-empty list; using default STUN.",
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
    return [
      ...fallbackIceServers,
      { urls: turnUrls, username: turnUser, credential: turnPassword },
    ];

  if (turnUrls.length || turnUser || turnPassword)
    console.warn(
      "Incomplete TURN; set TURN_URL, TURN_USER and TURN_PASSWORD together.",
    );

  return fallbackIceServers;
}

// The front-end lives in client/, next to this file: the server is the same
// for both the browser and the desktop app. VERTICE_CLIENT_DIR lets you
// point to another location on a host with a different layout.
const root = process.env.VERTICE_CLIENT_DIR
  ? join(resolve(process.env.VERTICE_CLIENT_DIR), sep)
  : fileURLToPath(new URL("../client/dist/", import.meta.url));
const defaultPort = Number(process.env.PORT || 8080);
const users = new Map();
const rooms = new Map();
const sockets = new Map();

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
const intervaloDePing = Number(process.env.VERTICE_PING_MS || 25000);

// When signaling drops, the media connection between browsers stays
// alive. That is why the seat in the room is held for a while: if the person
// comes back within that time, nobody is notified of a departure and the call
// continues without flickering.
const tempoDeRetomada = Number(process.env.VERTICE_RETOMADA_MS || 20000);
const sessoes = new Map();

// Chat is a separate module (server/chat/). From here it sees only this port — not
// the room map — and the server calls it through three hooks: `chat:*` messages,
// `/chat/` routes and room removed. Without chat (failed to start), voice continues.
let chat = null;
// Persistent accounts and roles: they only exist in server mode (DATABASE_URL or
// VERTICE_AUTH=servidor). In local mode the module is not even instantiated.
let contas = null;
// Rooms in the database (SQLite or Postgres). Without a database, they stay in memory only.
let salasDb = null;
// Sidebar groups: server-wide, the same for everyone. `null` = the
// client builds the default (voice/text) from the rooms it can see.
let gruposDasSalas = null;
// Interval between username changes. In server mode the accounts module
// enforces it; in local mode the same rule applies to in-memory accounts,
// so the number lives here too (`VERTICE_TROCAR_USUARIO_DIAS`).
let trocaDeUsuarioDias = 30;
/**
 * Exceptions that apply to the room: the group's, when it inherits, with the
 * room's own on top (the room always wins). Everything that decides access — list,
 * entry, chat, who sees the room — goes through here.
 */
function permissoesDaSala(room) {
  if (!room) return {};
  if (!room.herdaGrupo) return room.permissoes ?? {};
  return effectivePermissions(room, gruposDasSalas);
}

/** Bot socket: what it can reach comes from the token, not from room exceptions. */
const ehBot = (socket) => Boolean(socket?.conta?.bot);

/**
 * Clicking a bot button is capped per socket: the click becomes an event in the
 * bot program, and without this a client becomes a flood. The bucket lives on the socket itself —
 * it disappears with it, with no map to clean up.
 */
const CLIQUES_POR_MINUTO = 30;
function podeClicarNoBot(socket) {
  const agoraMs = Date.now();
  const balde = socket.cliquesDeBotao;
  if (!balde || agoraMs - balde.desde > 60_000) {
    socket.cliquesDeBotao = { desde: agoraMs, usados: 1 };
    return true;
  }
  if (balde.usados >= CLIQUES_POR_MINUTO) return false;
  balde.usados += 1;
  return true;
}

/**
 * Buttons the bot put on its card right now (it announces them through the gateway). Stays
 * `undefined` when there are no buttons, so the payload of non-bots does not grow.
 */
function botoesDe(socket) {
  if (!ehBot(socket)) return undefined;
  const list = bots?.buttonsOf?.(socket.conta?.id) ?? [];
  return list.length ? list : undefined;
}

/**
 * Per-room rules (access/talk). In local mode there are no accounts or roles:
 * the usual behavior applies. Without a name on the socket the handshake has not
 * happened yet — the list goes out complete and is filtered again after login.
 */
function canInRoomDe(socket, key, code = socket?.roomCode) {
  if (!contas || !socket?.name || !socket.conta) return true;
  if (!code) return false;
  const room = rooms.get(code);
  // The room creator is not locked out of their own room by mistake when closing @all.
  if (key === "acessar" && room?.owner && socket.conta.id === room.owner)
    return true;
  return canInRoom(socket.conta, permissoesDaSala(room), key);
}

/** Owner, Administrator, `gerenciar_salas`, or whoever created the room. */
function podeGerenciarSala(socket, room) {
  if (!contas || !room || !socket?.name) return false;
  const perfil = socket.conta;
  if (!perfil) return false;
  if (perfil.dono) return true;
  if ((perfil.permissoes ?? []).includes("gerenciar_salas")) return true;
  return Boolean(room.owner && room.owner === perfil.id);
}

/**
 * Same rule as `canInRoomDe("acessar")`, but for another person's profile:
 * the list of who can see the channel asks about every account, not just the
 * current socket.
 */
function podeVerSala(perfil, room) {
  if (!contas || !room || !perfil) return true;
  if (room.owner && perfil.id === room.owner) return true;
  return canInRoom(perfil, permissoesDaSala(room), "acessar");
}

const portaDasSalas = {
  roomOf: (socket) => socket.roomCode ?? null,
  members: (code) =>
    [...(rooms.get(code)?.members.values() ?? [])].map((member) => member.socket),
  send: (socket, message) => send(socket, message),
  socketByToken: (token) =>
    contas
      ? contas.socketByAccess(token)
      : [...sockets.values()].find((socket) => socket.token === token) ?? null,
  existingRooms: () => [...rooms.keys()],
  isRoomProtected: (code) => Boolean(rooms.get(code)?.senha),
  // Chat and effects ask here: room exceptions stay on the
  // server, and no module needs to know about roles.
  canAccess: (socket, code) => canInRoomDe(socket, "acessar", code),
  canChat: (socket, code) => canInRoomDe(socket, "conversar", code),
};

// Voice as seen by bots (server/bots/gateway.js). The bot joins the room like
// any participant: the mesh remains peer-to-peer, and the server
// only relays signaling — it never touches the audio.
const portaDaVoz = {
  /** Returns `{ nome, peers }` or `{ erro }`. */
  async entrar(socket, code) {
    const room = rooms.get(String(code ?? "").toUpperCase());
    if (!room) return { erro: "Sala não encontrada." };
    if (room.tipo === "texto") return { erro: "Esta sala é só de texto." };
    // No password check: the bot does not type a password, and what grants it
    // entry is the token (the panel's channel list), as for the Owner.
    if (!canInRoomDe(socket, "acessar", room.code))
      return { erro: "O bot não tem acesso a esta sala." };
    // The bot always publishes audio: there is no "muted" on its side.
    socket.presence = { muted: false, screenSharing: false, deafened: false };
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

  sair(socket) {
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
  reanunciar(socket) {
    if (!socket) return;
    updateMember(socket, { ...(socket.presence ?? {}), name: socket.name });
    announceRooms();
  },

  presenca(socket, { screenSharing } = {}) {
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
  whereIs({ contaId = null, nome = null } = {}) {
    if (!contaId && !nome) return null;
    for (const room of rooms.values()) {
      if (room.tipo === "texto") continue;
      for (const member of room.members.values()) {
        const mesmaConta = contaId && member.contaId === contaId;
        const mesmoNome = !contaId && !member.contaId && member.name === nome;
        if (mesmaConta || mesmoNome) return { code: room.code, nome: room.name };
      }
    }
    return null;
  },

  /** Offer/answer/candidate straight to the peer, if they are in the same room. */
  enviarPara(socket, para, signal) {
    const room = rooms.get(socket.roomCode ?? "");
    const target = room?.members.get(String(para));
    if (!target) return false;
    send(target.socket, { type: "signal", from: socket.id, signal });
    return true;
  },
};

// Global sound effects panel (server/effects/). Without it, the rest continues.
let efeitos = null;

async function iniciarEfeitos({ dados } = {}) {
  if (efeitos) return;
  try {
    // With MinIO configured, the audio goes to the `efeitos/` section of the bucket
    // (chat uses `chat/`, installers use `instaladores/`).
    const storage = process.env.VERTICE_CHAT_S3_ENDPOINT
      ? createS3Storage({
          endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
          bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
          user: process.env.VERTICE_CHAT_S3_USUARIO,
          password: process.env.VERTICE_CHAT_S3_SENHA,
          prefix: process.env.VERTICE_EFEITOS_S3_PREFIXO || "efeitos/",
        })
      : null;
    efeitos = await createEffects({
      storage,
      rooms: portaDasSalas,
      all: () => [...sockets.values()].filter((socket) => socket.name),
      dataDir: pastaDeDados(dados),
      databaseUrl: process.env.DATABASE_URL || undefined,
      // In local mode the old behavior (anyone can delete) continues.
      canRemove: (socket) =>
        contas ? contas.can(socket, "gerenciar_efeitos") : true,
      // Adding an effect is a role permission: in local mode, everyone can.
      canAdd: (socket) =>
        contas ? contas.can(socket, "adicionar_efeitos") : true,
    });
  } catch (erro) {
    console.error("Effects unavailable; voice continues without them:", erro.message);
  }
}

function lerDias(raw) {
  const dias = Number(raw);
  // Empty, zero or invalid: permanent.
  return Number.isFinite(dias) && dias > 0 ? dias : null;
}

// Everything that happens becomes an event here; the admin panel reads from this
// log. Before `iniciarRegistro` it only stores in memory; afterwards, also
// in the database (Postgres with DATABASE_URL, otherwise SQLite).
let registro = createLog();
let instaladores = null;
let persistenciaDoPainel = null;
let podaDosLogs = null;
let consoleCapturado = false;

const pastaDeDados = (data) => process.env.VERTICE_CHAT_DADOS || data || join(process.cwd(), "dados");

async function iniciarRegistro(data) {
  const pasta = pastaDeDados(data);
  // Whatever the server already writes to console.* (warnings, errors) is captured too.
  if (!consoleCapturado) {
    consoleCapturado = true;
    registro.capturarConsole(console);
  }
  const maxBytes = (Number(process.env.VERTICE_INSTALADOR_MAX_MB) || 1024) * 1024 * 1024;
  try {
    persistenciaDoPainel = await openPersistence({
      url: process.env.DATABASE_URL || undefined,
      arquivo: join(pasta, "admin.sqlite"),
    });
    await registro.usarPersistencia(persistenciaDoPainel.logs);
    // History that grows without end becomes a problem: keep the last N days.
    const dias = Number(process.env.VERTICE_LOG_DIAS) || 30;
    const podar = () => persistenciaDoPainel?.logs.podar(Date.now() - dias * 86_400_000).catch(() => {});
    await podar();
    podaDosLogs = setInterval(podar, 60 * 60 * 1000);
    podaDosLogs.unref();
    // Files go to the same bucket as chat, under another prefix (the chat's orphan
    // cleanup only looks at its own).
    const storage = process.env.VERTICE_CHAT_S3_ENDPOINT
      ? createS3Storage({
          endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
          bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
          user: process.env.VERTICE_CHAT_S3_USUARIO,
          password: process.env.VERTICE_CHAT_S3_SENHA,
          prefix: process.env.VERTICE_INSTALADOR_S3_PREFIXO || "instaladores/",
        })
      : createDiskStorage(join(pasta, "instaladores"));
    instaladores = createInstallers({ armazenamento, catalogo: persistenciaDoPainel.catalogo, maxBytes });
  } catch (erro) {
    // Without a database, the panel still works: history in memory, installers
    // on disk. They just do not survive recreating the container.
    registro.error("admin", `admin database unavailable; using disk and memory: ${erro.message}`);
    persistenciaDoPainel = null;
    instaladores = createInstallers({ pasta: join(pasta, "instaladores"), maxBytes });
  }
}

async function iniciarContas({ dados, config } = {}) {
  const resolvida = config ?? configuracaoDeContas(process.env);
  // Applies in both modes: in local mode the rule is enforced right here.
  trocaDeUsuarioDias = resolvida.trocaDeUsuarioDias;
  if (contas) return;
  if (resolvida.modo !== "servidor") return;
  // Failure here aborts startup: running without authentication in published mode
  // would be worse than not starting.
  contas = await createAccounts({
    connections: {
      send: (socket, message) => send(socket, message),
      all: () => [...sockets.values()].filter((socket) => socket.name),
      onLogout: (socket) => leaveRoom(socket),
      // The display name changed: the room, the resume seat and the list of who
      // can see the channel hold the old name. This file is what knows how to fix all of
      // that, not the accounts module.
      onNameChange: (socket) => {
        for (const session of sessoes.values())
          if (session.id === socket.id) session.name = socket.name;
        const room = rooms.get(socket.roomCode);
        const member = room?.members.get(socket.id);
        if (member) {
          member.name = socket.name;
          // `peer-updated` with the current values notifies the whole call.
          updateMember(socket, {});
        }
        void anunciarPessoas();
      },
      // After a role change, the room list is sent again so the tags
      // reflect the new hierarchy without waiting for the next presence update.
      announceRooms: () => announceRooms(),
      // On login, only this socket needs the list: it is now filtered by the
      // room permissions of the profile that just entered.
      announceRoomsTo: (socket) => {
        send(socket, { type: "rooms", rooms: roomList(socket) });
        // The sidebar groups go along: each one receives the server's
        // layout and whether they have the right to edit it.
        enviarGrupos(socket);
        // The account just came online: whoever has the people list
        // open needs to see the green dot without waiting for the next join.
        void anunciarPessoas();
      },
    },
    dataDir: pastaDeDados(dados),
    databaseUrl: process.env.DATABASE_URL || undefined,
    secret: resolvida.segredo,
    googleClientId: resolvida.googleClientId,
    guests: resolvida.convidados,
    minPassword: resolvida.senhaMinima,
    accessMinutes: resolvida.minutosDeAcesso,
    refreshDays: resolvida.diasDeRefresh,
    guestHours: resolvida.horasDeConvidado,
    usernameChangeDays: resolvida.trocaDeUsuarioDias,
    initialOwner: resolvida.donoInicial,
    log: {
      info: (...args) => registro.info(...args),
      warning: (...args) => registro.warning(...args),
      error: (...args) => registro.error(...args),
    },
  });
  registro.info(
    "contas",
    `server mode${process.env.DATABASE_URL ? " (DATABASE_URL)" : ""}: persistent accounts and active roles`,
  );
}

async function iniciarChat({ dados } = {}) {
  if (chat) return;
  try {
    chat = await createChat({
      rooms: portaDasSalas,
      // The environment variable, when present, overrides the caller's default
      // (the desktop app passes its own data folder).
      dataDir: pastaDeDados(dados),
      databaseUrl: process.env.DATABASE_URL || undefined,
      days: lerDias(process.env.VERTICE_CHAT_DIAS),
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
      fetchPreview: process.env.VERTICE_CHAT_PREVIAS === "0" ? null : createPreviewFetcher(),
      // In local mode nobody has a role, and the old behavior (anyone can
      // pin, only the author deletes) continues. In server mode, only those with
      // permission.
      canModerate: (socket) =>
        contas ? contas.can(socket, "moderar_chat") : false,
      canPin: (socket) =>
        contas ? contas.can(socket, "moderar_chat") : true,
      // Room exceptions: the same answer entry uses, so chat and
      // call never disagree about who can do what.
      canAccess: (socket, code) => portaDasSalas.canAccess(socket, code),
      canChat: (socket, code) => portaDasSalas.canChat(socket, code),
      // Mention: chat delivers the text, and resolving account/presence happens here.
      mention: (data) => avisarMencoes(data),
    });
  } catch (erro) {
    console.error("Chat unavailable; voice continues without it:", erro.message);
  }
}

// Bots (server/bots/): tokens generated in the panel, short session and, later, the
// gateway. Without the module, the rest of the server continues the same — only the
// `/api/bots` routes respond 503.
let bots = null;

async function iniciarBots({ dados } = {}) {
  if (bots) return;
  const pasta = pastaDeDados(dados);
  try {
    // Same secret as people's sessions: in SQLite it is generated under dados/, with
    // Postgres it is the required VERTICE_JWT_SEGREDO.
    const secret = await resolveSecret({
      secret: process.env.VERTICE_JWT_SEGREDO || null,
      dataDir: pasta,
      databaseUrl: process.env.DATABASE_URL || undefined,
    });
    bots = await createBots({
      dataDir: pasta,
      databaseUrl: process.env.DATABASE_URL || undefined,
      secret,
      accounts: contas,
      chat,
      resolveRoom: (code) => {
        const room = rooms.get(code);
        return room
          ? { code: room.code, name: room.name, tipo: room.tipo }
          : null;
      },
      // The bot's voice is one more peer in the mesh: it joins the room like any
      // participant and signaling goes through the server.
      voice: portaDaVoz,
      // Room access is checked on every event, not only on subscription: closing
      // the room (or removing the exception) takes effect immediately.
      canAccess: (socket, code) => portaDasSalas.canAccess(socket, code),
      // For the `*` wildcard: the module needs to know which channels exist (and be
      // notified when a new one is born).
      rooms: () =>
        [...rooms.values()].map((room) => ({
          code: room.code,
          name: room.name,
          tipo: room.tipo ?? "voz",
        })),
      iceServers: () => getIceServers(),
      log: {
        info: (...args) => registro.info(...args),
        warning: (...args) => registro.warning(...args),
        error: (...args) => registro.error(...args),
      },
    });
    registro.info("bot", "bots module ready");
  } catch (erro) {
    console.error("Bots unavailable; the rest continues without them:", erro.message);
  }
}

/**
 * An empty temporary room disappears — and its chat along with it. The others stay in the list
 * even when empty, because they are now persistent.
 */
function removerSeVazia(room) {
  if (!room || room.members.size > 0) return false;
  if (room.permanente || !room.temporaria) return false;
  return removerSala(room);
}

/** Removes the room from memory, the database and its chat. */
function removerSala(room) {
  if (!rooms.delete(room.code)) return false;
  if (salasDb)
    void salasDb
      .apagar(room.code)
      .catch((error) => console.error(`[rooms] could not delete ${room.code}:`, error.message));
  chat?.onRoomRemoved(room.code);
  return true;
}

// Handshake. The protocol number goes up when a change breaks the conversation
// between the two ends; the version is only for human reading. Client and server
// carry the same number, each in its own package — that is exactly why
// it must be checked instead of assumed.
const PROTOCOLO = 1;
// In the repository the version is in the root package.json; in the hosting
// package only the server's own exists, next to this file. Reading only one
// of the two made the server crash at startup in production.
const VERSAO = (() => {
  for (const caminho of ["../package.json", "./package.json"]) {
    try {
      const { version } = JSON.parse(
        readFileSync(new URL(caminho, import.meta.url), "utf8"),
      );
      // A package.json without a version (the minimum the Docker image writes) does not
      // work: move on to the next one instead of announcing "undefined".
      if (version) return version;
    } catch {
      /* try the next one */
    }
  }
  return "desconhecida";
})();

const MAX_NOME_DE_SALA = 40;

/** Name with accents and spaces, without control characters: it is what the person reads. */
function limparNomeDeSala(raw) {
  return String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, MAX_NOME_DE_SALA);
}

/** Code from a text: no accents, letters/numbers only, up to 8. */
function codigoDeSala(raw) {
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
function semearSalasPadrao({ persistir = true } = {}) {
  for (const padrao of defaultRooms) {
    if (rooms.has(padrao.code)) continue;
    const room = {
      ...padrao,
      owner: null,
      senha: null,
      permissoes: {},
      tipo: "voz",
      permanente: true,
      temporaria: false,
      criadaEm: Date.now(),
    };
    rooms.set(room.code, { ...room, members: new Map() });
    if (persistir)
      void salasDb?.save(room).catch((error) =>
        console.error(`[rooms] could not save ${room.code}:`, error.message),
      );
  }
}

/**
 * Loads the rooms from the database. Must run before chat: the chat's orphan cleanup
 * compares messages with `existingRooms()` and would delete the history of
 * a room that has not yet returned to memory.
 */
async function iniciarSalas({ dados } = {}) {
  if (salasDb) return;
  // Local mode (desktop) stays in memory, as always: there are no accounts to
  // manage rooms afterwards, and persisting would only create a room impossible to delete.
  if (!contas) {
    semearSalasPadrao({ persistir: false });
    return;
  }
  try {
    salasDb = await createRoomPersistence({
      databaseUrl: process.env.DATABASE_URL || undefined,
      dataDir: pastaDeDados(dados),
    });
    for (const room of await salasDb.list()) {
      // A temporary room exists only while people are in it. If one was left in the database (server
      // crash with someone inside), at startup it is already empty: discard it — its
      // chat is cleaned by the chat's `limparOrfas`, which runs next.
      if (room.temporaria) {
        void salasDb
          .apagar(room.code)
          .catch((error) =>
            console.error(`[rooms] could not discard temporary room ${room.code}:`, error.message),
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
    semearSalasPadrao();
    registro.info("salas", `${rooms.size} room(s) loaded from the database`);
    try {
      gruposDasSalas = readSavedLayout(await salasDb.readGroups());
    } catch (erro) {
      console.error("[rooms] could not read the groups:", erro.message);
    }
  } catch (erro) {
    console.error("Rooms without a database; continuing in memory only:", erro.message);
    salasDb = null;
    semearSalasPadrao({ persistir: false });
  }
}

// Every field that comes from the client goes through here: a numeric `message.code`
// used to crash the whole process in `String.replace`.
function text(value, max = 64) {
  return String(value ?? "")
    .trim()
    .slice(0, max);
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
function protegerSenha(password) {
  const sal = randomBytes(16);
  return { sal, key: scryptSync(password, sal, 32) };
}

function senhaConfere(protecao, tentativa) {
  if (!protecao) return true;
  const key = scryptSync(String(tentativa ?? ""), protecao.sal, 32);
  return timingSafeEqual(key, protecao.key);
}

function roomList(socket = null) {
  // Only rooms the person can access appear: a guest sees what @all allows,
  // and someone with a role also sees the rooms released to them.
  return [...rooms.values()]
    .filter((room) => canInRoomDe(socket, "acessar", room.code))
    .map((room) => {
      const { code, name, description, icon, members, senha, tipo } = room;
      return {
        code,
        name,
        description,
        icon,
        tipo: tipo === "texto" ? "texto" : "voz",
        count: members.size,
        // Only the fact that there is a password is public; the password itself never leaves the server.
        protegida: Boolean(senha),
        // The chat composer and the permissions button are drawn with this.
        podeConversar: canInRoomDe(socket, "conversar", code),
        gerenciar: podeGerenciarSala(socket, room),
        // Who is in the room, for the sidebar — except in password-protected rooms:
        // there only the count is public, as it always was.
        participantes: senha
          ? []
          : [...members.values()].map(({ id, name, account, muted, screenSharing, deafened, contaId }) => ({
              id,
              name,
              account: Boolean(account),
              muted: Boolean(muted),
              screenSharing: Boolean(screenSharing),
              deafened: Boolean(deafened),
              cargo: contas?.mainRoleOf(contaId) ?? null,
            })),
      };
    });
}

// Permanently removes whoever did not come back in time.
function encerrarSessao(token) {
  const session = sessoes.get(token);
  if (!session) return;
  sessoes.delete(token);
  clearTimeout(session.relogio);
  const room = rooms.get(session.roomCode);
  if (!room || !room.members.has(session.id)) return;
  room.members.delete(session.id);
  broadcast(room, { type: "peer-left", id: session.id });
  removerSeVazia(room);
  announceRooms();
}

function announceRooms() {
  // Each socket receives the list it can see — including `podeConversar`,
  // which changes immediately when someone edits the room permissions.
  for (const client of sockets.values())
    send(client, { type: "rooms", rooms: roomList(client) });
  // Who joined, left or had a permission change also changes the list of who can see
  // the channel. With no panel open, this queries nothing.
  void anunciarPessoas();
}

function leaveRoom(socket, { announce = true } = {}) {
  if (!socket.roomCode) return;
  const room = rooms.get(socket.roomCode);
  socket.roomCode = null;
  if (!room) return;
  room.members.delete(socket.id);
  registro.info("sala", `${socket.name} left ${room.code}`, { sala: room.code, id: socket.id });
  broadcast(room, { type: "peer-left", id: socket.id });
  // A user-created room that is now empty: it disappears from the list instead of accumulating.
  removerSeVazia(room);
  if (announce) announceRooms();
}

function broadcast(room, message, exceptId = null) {
  for (const member of room.members.values())
    if (member.id !== exceptId) send(member.socket, message);
}

function roomSnapshot(room, socket) {
  return [...room.members.values()]
    .filter((member) => member.id !== socket.id)
    .map(({ id, name, account, muted, screenSharing, deafened, contaId, socket }) => ({
      id,
      name,
      account,
      muted,
      screenSharing,
      deafened,
      cargo: contas?.mainRoleOf(contaId) ?? null,
      bot: Boolean(socket?.bot),
      botoes: botoesDe(socket),
    }));
}

function createRoom(socket, mensagem = {}) {
  const name = limparNomeDeSala(mensagem.name) || "Nova sala";
  const codigoDigitado = codigoDeSala(mensagem.code);
  const informouCodigo = Boolean(codigoDigitado);

  let code = codigoDigitado || codigoDeSala(name);
  if (!code) code = randomBytes(3).toString("hex").toUpperCase();

  if (rooms.has(code)) {
    if (informouCodigo)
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

  const limpa = String(mensagem.password ?? "");
  if (limpa && limpa.length < 4)
    return send(socket, {
      type: "error",
      message: "A senha da sala precisa de 4 caracteres ou mais.",
    });

  const tipo = mensagem.kind === "texto" ? "texto" : "voz";
  // A text room is a channel: nobody "joins" it, so there is no temporary room.
  // It stays until deleted — which is why a guest (who cannot delete) cannot create one.
  if (tipo === "texto" && contas && !socket.conta?.id)
    return send(socket, {
      type: "error",
      message: "Entre com uma conta para criar uma sala de texto.",
    });
  // A guest (no account) and local mode have no way to manage the voice room
  // afterwards: it starts temporary so it does not become a room nobody can delete.
  const temporaria =
    tipo === "texto" ? false : Boolean(mensagem.temporary) || !contas || !socket.conta?.id;
  const room = {
    code,
    name: name,
    description:
      (tipo === "texto"
        ? "sala de texto"
        : limpa
          ? "sala com senha"
          : "sala privada por convite") + (temporaria ? " · temporária" : ""),
    icon: tipo === "texto" ? "✎" : limpa ? "🔒" : "✦",
    tipo,
    // In server mode the room owner is the account; in local mode, the in-memory user.
    owner: socket.conta?.id ?? socket.user?.id ?? null,
    senha: limpa ? protegerSenha(limpa) : null,
    // A room starts open: @all exceptions, roles and accounts come later.
    permissoes: {},
    permanente: false,
    temporaria,
    criadaEm: Date.now(),
  };

  rooms.set(code, { ...room, members: new Map() });
  if (salasDb)
    void salasDb
      .salvar(room)
      .catch((error) => console.error(`[salas] não consegui guardar ${code}:`, error.message));

  registro.info(
    "sala",
    `${socket.name} created ${code} (“${name}”)${limpa ? " with a password" : ""}${temporaria ? ", temporary" : ""}`,
    { sala: code },
  );
  send(socket, {
    type: "room-created",
    code,
    name: name,
    tipo,
    protegida: Boolean(limpa),
    temporaria,
  });
  // The creator already has the room at hand: for voice, they join it; for text,
  // they open the channel (without a password: the creator already proved they know it).
  if (tipo === "texto") {
    // A bot with "all text channels" starts listening to the new room.
    bots?.onRoomCreated?.(code, "texto");
    // There is no `joinRoom` to notify everyone: the list goes out from here.
    announceRooms();
    return abrirSalaDeTexto(socket, { code }, { senhaConferida: true });
  }
  joinRoom(socket, code, limpa);
}

function joinRoom(socket, code, password) {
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
  if (room.senha && !ehBot(socket) && !senhaConfere(room.senha, password)) {
    // A dedicated type, not a generic error: this is how the client knows
    // to ask for the password instead of just showing a warning.
    const errada = password !== undefined && password !== null && password !== "";
    if (errada) registro.warning("sala", `wrong password in room ${room.code}: ${socket.name}`, { sala: room.code, ip: socket.ip });
    return send(socket, {
      type: "senha-necessaria",
      code: room.code,
      tentativaErrada: errada,
    });
  }
  // An @all/role/account exception can close the room — including for a guest,
  // who is only reached by the @all line.
  if (!canInRoomDe(socket, "acessar", room.code)) {
    registro.warning("sala", `access denied to room ${room.code}: ${socket.name}`, {
      sala: room.code,
      ip: socket.ip,
    });
    return send(socket, {
      type: "acesso-negado",
      code: room.code,
      message: "Você não tem acesso a esta sala.",
    });
  }
  leaveRoom(socket, { announce: false });
  socket.roomCode = normalizedCode;
  // Joined a room: the chat they were reading from outside is no longer the writing
  // target. The new room's chat is requested by the client right after.
  chat?.onJoin(socket);
  registro.info("sala", `${socket.name} joined ${normalizedCode}`, {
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
  };
  room.members.set(socket.id, {
    id: socket.id,
    socket,
    name: socket.name,
    account: Boolean(socket.user),
    contaId: socket.conta?.id ?? null,
    muted: presence.muted,
    screenSharing: presence.screenSharing,
    deafened: presence.deafened,
  });
  send(socket, {
    type: "room-joined",
    room: {
      code: room.code,
      name: room.name,
      description: room.description,
      icon: room.icon,
      tipo: room.tipo === "texto" ? "texto" : "voz",
      protegida: Boolean(room.senha),
      podeConversar: canInRoomDe(socket, "conversar", room.code),
      gerenciar: podeGerenciarSala(socket, room),
    },
    peers: roomSnapshot(room, socket),
  });
  broadcast(
    room,
    {
      type: "peer-joined",
      peer: {
        id: socket.id,
        name: socket.name,
        account: Boolean(socket.user),
        muted: presence.muted,
        screenSharing: presence.screenSharing,
        deafened: presence.deafened,
        cargo: contas?.mainRoleOf(socket.conta?.id) ?? null,
        bot: Boolean(socket.bot),
        botoes: botoesDe(socket),
      },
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
      peer: {
        id: member.id,
        name: member.name,
        account: member.account,
        muted: member.muted,
        screenSharing: member.screenSharing,
        deafened: member.deafened,
        cargo: contas?.mainRoleOf(member.socket?.conta?.id) ?? null,
        bot: Boolean(member.socket?.bot),
        botoes: botoesDe(member.socket),
      },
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
async function pessoasDaSala(room) {
  const people = [];
  const online = new Set();
  for (const cliente of sockets.values()) {
    if (cliente.conta?.id) online.add(cliente.conta.id);
    if (cliente.user?.id) online.add(cliente.user.id);
  }
  const anotar = (person) => {
    const repetida = people.some(
      (p) => p.usuario === person.usuario && Boolean(p.visitante) === Boolean(person.visitante),
    );
    if (!repetida) people.push(person);
  };

  // Bots that can see this channel (panel: `canaisTexto`/`canaisVoz`), online
  // when their gateway is connected. They do not go through role or account checks.
  for (const bot of (await bots?.activeBots()) ?? []) {
    const enxerga =
      Boolean(botChannel(bot, room.code)) || canJoinVoice(bot, room.code);
    if (!enxerga) continue;
    anotar({
      contaId: bot.id,
      usuario: bot.usuario,
      exibicao: bot.exibicao,
      bot: true,
      online: Boolean(bots?.gateway?.isConnected(bot.id)),
    });
  }

  if (contas) {
    for (const { contaId, usuario, exibicao, dono, cargo, perfil } of await contas.profilesByAccount()) {
      if (!podeVerSala(perfil, room)) continue;
      anotar({ contaId, usuario, exibicao, dono, cargo, online: online.has(contaId) });
    }
    for (const cliente of sockets.values()) {
      if (!cliente.name || cliente.conta?.id || cliente.user?.id) continue;
      if (!canInRoomDe(cliente, "acessar", room.code)) continue;
      anotar({ usuario: cliente.name, visitante: true, online: true });
    }
  } else {
    for (const user of users.values())
      anotar({
        contaId: user.id,
        usuario: user.username,
        // In local mode the nick lives in the in-memory registration; the login remains
        // `username`.
        exibicao: user.exibicao ?? user.username,
        online: online.has(user.id),
      });
    for (const cliente of sockets.values()) {
      if (!cliente.name || cliente.user?.id) continue;
      anotar({ usuario: cliente.name, visitante: true, online: true });
    }
  }

  // Online people first: the list is for seeing who you can talk to.
  // The order is by the visible name, which is what the screen shows.
  const visibleName = (person) => person.exibicao ?? person.usuario;
  return people.sort(
    (a, b) =>
      Number(b.online) - Number(a.online) ||
      visibleName(a).localeCompare(visibleName(b), "pt-BR"),
  );
}

/**
 * Answers who can see the room. Only those who can see it may ask — and the request
 * also subscribes to the next changes (joined, left, went offline), which arrive
 * through the same `sala:pessoas` without the client needing to ask again.
 */
async function enviarPessoas(socket, message) {
  const code = text(message.code, 8).toUpperCase();
  const room = rooms.get(code);
  if (!room || !canInRoomDe(socket, "acessar", room.code))
    return send(socket, {
      type: "sala:pessoas",
      code,
      pessoas: [],
      erro: "Você não enxerga esta sala.",
    });
  socket.pessoasDe ??= new Set();
  socket.pessoasDe.add(room.code);
  try {
    send(socket, {
      type: "sala:pessoas",
      code: room.code,
      pessoas: await pessoasDaSala(room),
    });
  } catch (erro) {
    console.error("[room] people:", erro);
    send(socket, {
      type: "sala:pessoas",
      code: room.code,
      pessoas: [],
      erro: "Não consegui listar quem vê esta sala.",
    });
  }
}

/**
 * Resends the list to whoever has it open. With nobody watching, it queries
 * nothing: presence and room joins do not cost database calls for nothing.
 */
async function anunciarPessoas(code = null) {
  const porSala = new Map();
  for (const cliente of sockets.values()) {
    for (const code of cliente.pessoasDe ?? []) {
      if (code && code !== code) continue;
      const list = porSala.get(code) ?? [];
      list.push(cliente);
      porSala.set(code, list);
    }
  }
  for (const [code, clientes] of porSala) {
    const room = rooms.get(code);
    let people = [];
    if (room) {
      try {
        people = await pessoasDaSala(room);
      } catch (erro) {
        console.error("[room] people:", erro);
      }
    }
    for (const cliente of clientes) send(cliente, { type: "sala:pessoas", code, pessoas: people });
  }
}

// ---- in-memory account identity --------------------------------------

/**
 * In local mode there is no JWT or roles: the account is an object in `users`. Even so,
 * it responds in the same profile format as server mode — the Account tab
 * is a single one, and the nick must mean the same thing in both modes.
 */
const nomeVisivelDaContaLocal = (user) => user?.exibicao || user?.username || "";

function trocaDaContaLocal(user) {
  const proximaEm = nextUsernameChange(
    { usuario_trocado_em: user?.usuarioTrocadoEm, criada_em: user?.criadaEm },
    { dias: trocaDeUsuarioDias, agora: Date.now() },
  );
  return {
    dias: trocaDeUsuarioDias,
    proximaEm,
    faltamDias: daysUntil(proximaEm, Date.now()),
  };
}

function perfilLocal(user) {
  return {
    id: user.id,
    usuario: user.username,
    exibicao: nomeVisivelDaContaLocal(user),
    dono: false,
    convidado: false,
    comSenha: true,
    cargos: [],
    permissoes: [],
    troca: trocaDaContaLocal(user),
  };
}

/**
 * The nick changed: every socket of this account starts signing with the new name. Room,
 * resume seat and list of who can see store names, so they are fixed
 * here — the same work `aoTrocarNome` does in server mode.
 */
function aplicarNomeLocal(user) {
  const name = nomeVisivelDaContaLocal(user);
  for (const cliente of sockets.values()) {
    if (cliente.user !== user) continue;
    const anterior = cliente.name;
    cliente.name = name;
    for (const session of sessoes.values())
      if (session.id === cliente.id) session.name = name;
    if (anterior !== name) {
      const room = rooms.get(cliente.roomCode);
      const member = room?.members.get(cliente.id);
      if (member) {
        member.name = name;
        updateMember(cliente, {});
      }
    }
    send(cliente, { type: "conta:perfil", perfil: perfilLocal(user) });
  }
  announceRooms();
  void anunciarPessoas();
}

/** Account tab error in local mode, in the same format as server mode. */
const erroDeIdentidade = (socket, origem, message, code = "validacao") =>
  send(socket, { type: "conta:erro", message, code, origem });

// ---- mentions ---------------------------------------------------------------

/** Same rule as the client: `@nome` as a whole word, case-insensitive. */
function mencionaNoTexto(texto, name) {
  if (!texto || !name) return false;
  const target = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w@])@${target}(?![\\w.-])`, "i").test(texto);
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
async function avisarMencoes({ id, sala: code, texto, autor, autorConta }) {
  const room = rooms.get(code);
  if (!room) return;
  for (const cliente of sockets.values()) {
    // Server mode has a profile; in local mode the account is the in-memory record.
    const account = cliente.conta ?? null;
    const local = contas ? null : cliente.user ?? null;
    const contaId = account?.id ?? local?.id ?? null;
    if (!contaId || contaId === autorConta) continue;
    const user = account?.usuario ?? local?.username ?? null;
    const exibicao = account?.exibicao ?? local?.exibicao ?? user;
    if (!mencionaNoTexto(texto, user) && !mencionaNoTexto(texto, exibicao))
      continue;
    if (contas && !podeVerSala(account, room)) continue;
    send(cliente, {
      type: "chat:mencao",
      id,
      de: autor,
      sala: { code: room.code, name: room.name },
      texto,
    });
    registro.info("chat", `mention notified: ${cliente.name}`, {
      sala: room.code,
      para: cliente.name,
    });
  }
}

// ---- sidebar groups -----------------------------------------------

/**
 * Who organizes the groups: Owner and Administrator. In local mode there are no roles —
 * the account created in the app (register/login) counts, not the guest. A guest
 * never edits the server layout.
 */
function podeEditarGrupos(socket) {
  if (!socket?.name) return false;
  if (!contas) return Boolean(socket.user);
  const perfil = socket.conta;
  if (!perfil?.id) return false;
  return Boolean(perfil.dono || (perfil.permissoes ?? []).includes("administrador"));
}

function enviarGrupos(socket) {
  if (!socket?.name) return;
  const podeEditar = podeEditarGrupos(socket);
  // Each group's exceptions only matter to whoever organizes them — the rest of the
  // server does not need to know who was blocked from where.
  const layout =
    gruposDasSalas && !podeEditar
      ? {
          grupos: gruposDasSalas.grupos.map(({ permissoes, ...resto }) => resto),
          soltas: gruposDasSalas.soltas,
        }
      : gruposDasSalas;
  send(socket, { type: "sala:grupos", layout, podeEditar });
}

/** New layout for everyone — each with their own `podeEditar`. */
function anunciarGrupos() {
  for (const cliente of sockets.values()) enviarGrupos(cliente);
}

/**
 * Saves the layout (Owner/Administrator only). The client sends the whole layout,
 * because it is the one holding the list; the server cleans, stores and distributes it.
 */
function definirGrupos(socket, message) {
  if (!podeEditarGrupos(socket))
    return send(socket, {
      type: "sala:erro",
      message: "Só o Dono ou um Administrador organiza os grupos de salas.",
    });
  // Each group's permissions come along; if an older client does not send them,
  // the ones already stored remain valid.
  gruposDasSalas = cleanLayout(message.layout, gruposDasSalas?.grupos);
  salvarLayoutNoBanco();
  registro.info("sala", `${socket.name} organized the room groups`);
  anunciarGrupos();
}

function salvarLayoutNoBanco() {
  if (!salasDb) return;
  void salasDb
    .salvarGrupos(JSON.stringify(gruposDasSalas))
    .catch((error) =>
      console.error("[rooms] could not save the groups:", error.message),
    );
}

// ---- group permissions ---------------------------------------------------

function acharGrupo(grupoId) {
  const id = text(grupoId, 32);
  if (!id) return null;
  return gruposDasSalas?.grupos.find((group) => group.id === id) ?? null;
}

/** Group with (or without) exceptions — with none, the key does not even appear. */
function comPermissoes(group, permissions) {
  const { permissoes: anteriores, ...resto } = group;
  return Object.keys(permissions).length > 0 ? { ...resto, permissoes: permissions } : resto;
}

/**
 * The group's exceptions and who can be a target (roles and accounts). Groups are an
 * Owner/Administrator matter: reading uses the same check as writing.
 */
async function enviarPermissoesDoGrupo(socket, message) {
  if (!podeEditarGrupos(socket))
    return send(socket, {
      type: "sala:erro",
      message: "Só o Dono ou um Administrador mexe nas permissões dos grupos.",
    });
  const group = acharGrupo(message?.grupoId);
  if (!group)
    return send(socket, { type: "sala:erro", message: "Grupo não encontrado." });
  try {
    const [cargos, membros] = await Promise.all([
      contas?.publicRoles?.() ?? [],
      contas?.publicMembers?.() ?? [],
    ]);
    send(socket, {
      type: "sala:grupo:permissoes",
      grupoId: group.id,
      nome: group.nome,
      permissoes: group.permissoes ?? {},
      catalogo: ROOM_PERMISSIONS,
      cargos,
      membros,
    });
  } catch (erro) {
    console.error("[room] group permissions:", erro);
    send(socket, {
      type: "sala:erro",
      message: "Não consegui ler as permissões deste grupo.",
    });
  }
}

/**
 * Sets (allow/deny) or removes (null = inherit) a group exception. Rooms that
 * inherit change access immediately: the list is recalculated and whoever
 * lost access leaves.
 */
function definirPermissaoDoGrupo(socket, message) {
  if (!podeEditarGrupos(socket))
    return send(socket, {
      type: "sala:erro",
      message: "Só o Dono ou um Administrador mexe nas permissões dos grupos.",
    });
  const group = acharGrupo(message?.grupoId);
  if (!group)
    return send(socket, { type: "sala:erro", message: "Grupo não encontrado." });

  const key = String(message.key ?? "");
  if (!ROOM_KEYS.includes(key))
    return send(socket, { type: "sala:erro", message: "Permissão desconhecida." });
  const target = String(message.target ?? "");
  if (!validTarget(target))
    return send(socket, { type: "sala:erro", message: "Alvo desconhecido." });

  const value = readValue(message.valor);
  const proximas = { ...(group.permissoes ?? {}) };
  const doAlvo = { ...(proximas[target] ?? {}) };
  if (value) doAlvo[key] = value;
  else delete doAlvo[key];
  if (Object.keys(doAlvo).length > 0) proximas[target] = doAlvo;
  else delete proximas[target];
  const permissions = cleanRoomPermissions(proximas);

  gruposDasSalas = {
    grupos: (gruposDasSalas?.grupos ?? []).map((item) =>
      item.id === group.id ? comPermissoes(item, permissions) : item,
    ),
    soltas: gruposDasSalas?.soltas ?? [],
  };
  salvarLayoutNoBanco();
  registro.info(
    "sala",
    `${socket.name} changed "${key}" from ${target} in group ${group.nome} to ${value ?? "inherit"}`,
  );

  expulsarQuemPerdeuAcesso();
  anunciarGrupos();
  announceRooms();
  void enviarPermissoesDoGrupo(socket, { grupoId: group.id });
}

/**
 * A separate option, per room: inherit (or not) the exceptions of the group it
 * is in. Reversible — turning it off means only what is in the room itself applies.
 */
function definirHerancaDaSala(socket, message) {
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, { type: "sala:erro", message: "Sala não encontrada." });
  if (!podeGerenciarSala(socket, room))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Você não pode mudar as permissões desta sala.",
    });

  const herdar = Boolean(message.herdar);
  if (herdar && !groupOfRoom(gruposDasSalas, room.code))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Esta sala não está em nenhum grupo para herdar.",
    });

  room.herdaGrupo = herdar;
  if (salasDb)
    void salasDb
      .update(room.code, { herdaGrupo: herdar })
      .catch((error) =>
        console.error(
          `[rooms] could not save inheritance for ${room.code}:`,
          error.message,
        ),
      );

  registro.info(
    "sala",
    `${socket.name} ${herdar ? "enabled" : "disabled"} group inheritance in ${room.code}`,
    { sala: room.code },
  );

  expulsarQuemPerdeuAcesso(room.code);
  announceRooms();
  void enviarPermissoesDaSala(socket, room.code);
}

/**
 * After changing a permission (room or group), whoever is inside without
 * being able to see it anymore leaves: continuing to hear the room would mean the rule only applies
 * on paper.
 */
function expulsarQuemPerdeuAcesso(code = null) {
  for (const cliente of sockets.values()) {
    if (!cliente.roomCode) continue;
    if (code && cliente.roomCode !== code) continue;
    if (canInRoomDe(cliente, "acessar", cliente.roomCode)) continue;
    send(cliente, {
      type: "acesso-removido",
      code: cliente.roomCode,
      message: "Seu acesso a esta sala foi removido.",
    });
    leaveRoom(cliente, { announce: false });
  }
}

// ---- room permissions ---------------------------------------------------

/**
 * Returns the room's exception map plus who can be a target (roles and accounts).
 * Only answers those who manage the room: it is the same check as writing.
 */
async function enviarPermissoesDaSala(socket, code) {
  const room = rooms.get(text(code, 8).toUpperCase());
  if (!room)
    return send(socket, { type: "sala:erro", message: "Sala não encontrada." });
  if (!podeGerenciarSala(socket, room))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Você não pode gerenciar as permissões desta sala.",
    });
  try {
    const [cargos, membros] = await Promise.all([
      contas?.publicRoles?.() ?? [],
      contas?.publicMembers?.() ?? [],
    ]);
    const group = groupOfRoom(gruposDasSalas, room.code);
    send(socket, {
      type: "sala:permissoes",
      code: room.code,
      permanente: Boolean(room.permanente),
      // The room's own exceptions — inheritance is a layer on top, not a copy.
      permissoes: room.permissoes ?? {},
      herdaGrupo: Boolean(room.herdaGrupo),
      grupo: group ? { id: group.id, nome: group.nome, permissoes: group.permissoes ?? {} } : null,
      catalogo: ROOM_PERMISSIONS,
      cargos,
      membros,
    });
  } catch (erro) {
    console.error("[room] permissions:", erro);
    send(socket, {
      type: "sala:erro",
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
function definirPermissaoDaSala(socket, message) {
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, { type: "sala:erro", message: "Sala não encontrada." });
  if (!podeGerenciarSala(socket, room))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Você não pode gerenciar as permissões desta sala.",
    });
  const key = String(message.key ?? "");
  if (!ROOM_KEYS.includes(key))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Permissão desconhecida.",
    });
  const target = String(message.target ?? "");
  if (!validTarget(target))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Alvo desconhecido.",
    });

  const value = readValue(message.valor);
  const proximas = { ...(room.permissoes ?? {}) };
  const doAlvo = { ...(proximas[target] ?? {}) };
  if (value) doAlvo[key] = value;
  else delete doAlvo[key];
  if (Object.keys(doAlvo).length > 0) proximas[target] = doAlvo;
  else delete proximas[target];
  room.permissoes = cleanRoomPermissions(proximas);
  if (salasDb)
    void salasDb
      .update(room.code, { permissoes: room.permissoes })
      .catch((error) =>
        console.error(`[rooms] could not save permissions for ${room.code}:`, error.message),
      );

  registro.info(
    "sala",
    `${socket.name} changed "${key}" from ${target} in ${room.code} to ${value ?? "inherit"}`,
    { sala: room.code },
  );

  // A single exit for the case: people and bots. There used to be a copy of this loop
  // here, and it did not know about the bot's virtual socket.
  expulsarQuemPerdeuAcesso(room.code);

  // The list carries `podeConversar` and the recalculated room for everyone.
  announceRooms();
  void enviarPermissoesDaSala(socket, room.code);
}

/**
 * Opens a text room for reading and writing, without joining the call. Does not
 * become a member: whoever is already in a voice room stays in it.
 */
async function abrirSalaDeTexto(socket, message, { senhaConferida = false } = {}) {
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, { type: "sala:erro", texto: true, message: "Sala não encontrada." });
  if (room.tipo !== "texto")
    return send(socket, {
      type: "sala:erro",
      texto: true,
      code: room.code,
      message: "Essa sala é de voz: entre por ela.",
    });
  if (!canInRoomDe(socket, "acessar", room.code))
    return send(socket, {
      type: "acesso-negado",
      code: room.code,
      message: "Você não tem acesso a esta sala.",
    });
  if (!senhaConferida && !ehBot(socket) && room.senha && !senhaConfere(room.senha, message.password)) {
    const errada =
      message.password !== undefined && message.password !== null && message.password !== "";
    if (errada)
      registro.warning("sala", `wrong password in text room ${room.code}: ${socket.name}`, {
        sala: room.code,
        ip: socket.ip,
      });
    return send(socket, {
      type: "senha-necessaria",
      code: room.code,
      tentativaErrada: errada,
      texto: true,
    });
  }
  if (!chat)
    return send(socket, {
      type: "sala:erro",
      texto: true,
      code: room.code,
      message: "O chat não está disponível neste servidor.",
    });
  try {
    await chat.openReading(socket, room.code);
  } catch (erro) {
    console.error("[room] open text room:", erro);
    return send(socket, {
      type: "sala:erro",
      texto: true,
      code: room.code,
      message: "Não consegui abrir o chat desta sala.",
    });
  }
  registro.info("sala", `${socket.name} opened text room ${room.code}`, {
    sala: room.code,
    id: socket.id,
  });
  send(socket, {
    type: "sala-aberta",
    code: room.code,
    name: room.name,
    description: room.description,
    icon: room.icon,
    tipo: "texto",
    podeConversar: canInRoomDe(socket, "conversar", room.code),
    gerenciar: podeGerenciarSala(socket, room),
  });
}

/**
 * Deletes the room for good (memory, database and chat). Only those who manage it, and never the
 * three default ones. Whoever was inside receives `sala-apagada` and leaves.
 */
function apagarSala(socket, message) {
  const room = rooms.get(text(message.code, 8).toUpperCase());
  if (!room)
    return send(socket, { type: "sala:erro", message: "Sala não encontrada." });
  if (!podeGerenciarSala(socket, room))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Você não pode apagar esta sala.",
    });
  if (room.permanente)
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "As salas padrão não podem ser apagadas.",
    });

  for (const cliente of [...sockets.values()]) {
    if (cliente.roomCode !== room.code) continue;
    send(cliente, {
      type: "sala-apagada",
      code: room.code,
      message: "Esta sala foi apagada.",
    });
    leaveRoom(cliente, { announce: false });
  }

  // Whoever deletes a text room is not inside it (it is a channel): the confirmation
  // notice goes straight to the requester.
  if (socket.roomCode !== room.code)
    send(socket, { type: "sala-apagada", code: room.code, message: "Esta sala foi apagada." });

  removerSala(room);
  registro.info("sala", `${socket.name} apagou ${room.code}`, { sala: room.code });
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
  ".css": "text/css",
  ".json": "application/json",
  ".map": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

// The client is a single page: any route without an extension returns index so
// the app can handle navigation (an invite link, for example).
function caminhoDoArquivo(requestPath) {
  if (requestPath === "/" || !extname(requestPath)) return "index.html";
  try {
    return decodeURIComponent(requestPath).slice(1);
  } catch {
    return null; // malformed percent-encoding: not a path that exists here
  }
}

/** Who is on the other side: behind Cloudflare/proxy its header wins. */
function ipDoPedido(pedido) {
  return (
    pedido.headers["cf-connecting-ip"] ||
    String(pedido.headers["x-forwarded-for"] ?? "").split(",")[0].trim() ||
    pedido.socket?.remoteAddress ||
    "?"
  );
}

const requestHandler = async (request, response) => {
  // Route matrix: unknown /api is a JSON 404, never the SPA index.
  const urlDoPedido = new URL(
    request.url,
    `http://${request.headers.host || "localhost"}`,
  );
  if (httpPolicy(request.method, urlDoPedido.pathname).acesso === "inexistente")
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
    if (efeitos) {
      try {
        if (await efeitos.onHttp(request, response)) return;
      } catch (erro) {
        console.error("[efeitos]", erro);
        if (!response.headersSent) response.writeHead(500).end();
        else response.destroy();
        return;
      }
    }
    return response.writeHead(efeitos ? 404 : 503).end();
  }
  const requestPath = new URL(request.url, `http://${request.headers.host}`)
    .pathname;
  // Runtime config: the client reads the instance's default language without a rebuild.
  if (requestPath === "/config.js") {
    response.writeHead(200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return response.end(
      `window.__VERTICE_IDIOMA__ = ${JSON.stringify(instanceLanguage())};`,
    );
  }
  if (requestPath === "/api/downloads") {
    response.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return response.end(
      JSON.stringify(instaladores ? await instaladores.publicos() : { versao: null, links: [] }),
    );
  }
  const download = /^\/baixar\/([\w-]+)\/[^/]+$/.exec(requestPath);
  if (download) {
    const file = await instaladores?.abrir(download[1]);
    if (!file) return response.writeHead(404).end("Not found");
    const { entrada, fluxo } = file;
    registro.info("download", `${entrada.rotulo} ${entrada.versao} baixado`, {
      id: entrada.id,
      ip: ipDoPedido(request),
    });
    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": entrada.tamanho,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(entrada.nome)}`,
      "X-Content-Type-Options": "nosniff",
    });
    fluxo.on("error", () => response.destroy());
    return fluxo.pipe(response);
  }
  const relativePath = caminhoDoArquivo(requestPath);
  if (!relativePath) return response.writeHead(404).end("Not found");
  const filePath = normalize(join(root, relativePath));
  if (!filePath.startsWith(root))
    return response.writeHead(403).end("Forbidden");
  const tipo = mimeTypes[extname(filePath)];
  if (!tipo) return response.writeHead(404).end("Not found");
  try {
    const data = await readFile(filePath);
    // charset only makes sense in text; in a binary font it is noise.
    response.writeHead(200, {
      "Content-Type":
        tipo.startsWith("text/") || tipo.endsWith("javascript")
          ? `${tipo}; charset=utf-8`
          : tipo,
    });
    response.end(data);
  } catch {
    response.writeHead(404).end("Not found");
  }
};

/** Closes the connection saying why, so the client can show the reason. */
function recusar(socket, motivo) {
  send(socket, {
    type: "incompativel",
    message: motivo,
    protocolo: PROTOCOLO,
    versao: VERSAO,
  });
  setTimeout(() => {
    try {
      socket.close(4001, "incompativel");
    } catch {
      /* already closed */
    }
  }, 50);
}

function handleConnection(socket, pedido) {
  socket.id = randomUUID();
  socket.ip = pedido ? ipDoPedido(pedido) : "?";
  registro.info("conexao", "connection opened", { id: socket.id, ip: socket.ip });
  socket.ultimoSinal = Date.now();
  // The protocol pong is automatic in any browser, including
  // clients from older versions. Requiring an application-level response
  // would disconnect exactly those who do not yet have the new code.
  socket.on("pong", () => {
    socket.ultimoSinal = Date.now();
  });
  socket.presence = { muted: true, screenSharing: false };
  sockets.set(socket.id, socket);
  socket.on("error", (error) =>
    console.error("Socket error:", error.message),
  );
  // First message, always: it proves that the other side is a
  // Vértice server, and not some random site that answered the connection.
  send(socket, {
    type: "vertice",
    protocolo: PROTOCOLO,
    versao: VERSAO,
  });

  socket.on("message", async (raw) => {
    socket.ultimoSinal = Date.now();
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return send(socket, { type: "error", message: "Mensagem inválida." });
    }
    // A malformed message must not take down the whole server.
    try {
      if (!socket.apresentado) {
        if (message.type !== "cliente")
          return recusar(
            socket,
            "Este servidor precisa de um cliente Vértice atualizado.",
          );
        if (message.protocolo !== PROTOCOLO)
          return recusar(
            socket,
            `Cliente na versão ${message.versao ?? "desconhecida"} (protocolo ${message.protocolo}) ` +
              `e servidor na ${VERSAO} (protocolo ${PROTOCOLO}). Atualize o aplicativo.`,
          );
        socket.apresentado = true;
        registro.info("conexao", "client introduced", {
          id: socket.id,
          versao: message.versao,
          protocolo: message.protocolo,
        });
        // Only after the handshake does the client get an identity and the room
        // list: before that there is no one to talk to.
        socket.token = randomUUID();
        send(socket, { type: "session", id: socket.id, token: socket.token });
        send(socket, { type: "ice-config", servers: await getIceServers() });
        send(socket, { type: "rooms", rooms: roomList(socket) });
        // The client needs to know how to log in: local mode (in-memory accounts,
        // no roles), server mode (JWT, Google, guest) and the limits.
        send(socket, {
          type: "auth-config",
          ...(contas?.capabilities ?? {
            modo: "local",
            registro: "aberto",
            senhaMinima: 4,
            cargos: false,
            convidados: true,
            google: false,
            expiracaoAcessoMs: 0,
            expiracaoRefreshMs: 0,
          }),
        });
        return;
      }
      // Route coverage: every known message has a policy; anything not
      // in the matrix is refused before reaching any module.
      const decisao = authorizeMessage(socket, message, { contas });
      if (decisao.negado) {
        // Roles and members have their own error: the management screen shows
        // the reason in the panel, not as a loose warning.
        if (
          String(message.type).startsWith("cargo:") ||
          String(message.type).startsWith("membro:")
        )
          return send(socket, {
            type: "conta:erro",
            message: decisao.mensagem,
            code: "permissao",
          });
        return send(socket, { type: "error", message: decisao.mensagem });
      }
      if (contas && (await contas.onMessage(socket, message))) return;
      await handleClientMessage(socket, message);
    } catch (error) {
      console.error("Message rejected:", error);
      send(socket, { type: "error", message: "Não entendi essa mensagem." });
    }
  });
  socket.on("close", () => {
    registro.info("conexao", `connection closed${socket.name ? `: ${socket.name}` : ""}`, {
      id: socket.id,
      ip: socket.ip,
    });
    sockets.delete(socket.id);
    chat?.onDisconnect(socket);
    contas?.onDisconnect(socket);
    // Offline is also a list change — including for someone who was only
    // reading a channel and has no voice room.
    void anunciarPessoas();
    // Holds the seat: whoever drops and comes back right away resumes the same identity.
    if (socket.name && socket.roomCode) {
      const token = socket.token;
      const session = {
        token,
        id: socket.id,
        name: socket.name,
        user: socket.user,
        presence: socket.presence,
        roomCode: socket.roomCode,
        sid: socket.sid ?? null,
        conta: socket.conta ?? null,
        // The list of who can see the channel stays open after the drop.
        pessoasDe: socket.pessoasDe ?? null,
        expira: Date.now() + tempoDeRetomada,
      };
      session.relogio = setTimeout(() => encerrarSessao(token), tempoDeRetomada);
      sessoes.set(token, session);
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
    if (message.type === "eco")
      return send(socket, { type: "eco", t: message.t });

    if (message.type === "retomar") {
      const session = sessoes.get(text(message.token, 64));
      const room = session && rooms.get(session.roomCode);
      const member = room?.members.get(session.id);
      if (!session || !member) return send(socket, { type: "retomada-falhou" });

      clearTimeout(session.relogio);
      sessoes.delete(session.token);
      // Resumes the old identity: for others, nothing happened.
      sockets.delete(socket.id);
      socket.id = session.id;
      socket.name = session.name;
      socket.user = session.user;
      socket.presence = session.presence;
      socket.roomCode = session.roomCode;
      // The account session remains the same: the JWT for HTTP routes points
      // to this socket again.
      socket.sid = session.sid ?? null;
      socket.conta = session.conta ?? null;
      socket.pessoasDe = session.pessoasDe ?? null;
      socket.token = randomUUID();
      sockets.set(socket.id, socket);
      member.socket = socket;
      await contas?.onResume(socket);
      send(socket, {
        type: "retomado",
        id: socket.id,
        token: socket.token,
        name: socket.name,
        account: Boolean(socket.user),
        ...(socket.conta ? { perfil: socket.conta } : {}),
        room: {
          code: room.code,
          name: room.name,
          description: room.description,
          icon: room.icon,
          tipo: room.tipo === "texto" ? "texto" : "voz",
          protegida: Boolean(room.senha),
          podeConversar: canInRoomDe(socket, "conversar", room.code),
          gerenciar: podeGerenciarSala(socket, room),
        },
        peers: roomSnapshot(room, socket),
      });
      send(socket, { type: "rooms", rooms: roomList(socket) });
      // Back: the account is online again for those viewing the list.
      void anunciarPessoas();
      enviarGrupos(socket);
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
        (!existing || existing.password !== password)
      ) {
        registro.warning("conta", `login recusado: ${username}`, { ip: socket.ip });
        return send(socket, {
          type: "auth-error",
          message: "Nome ou senha incorretos.",
        });
      }
      const user =
        existing || {
          id: randomUUID(),
          username,
          password,
          // An in-memory account also has a nick and a deadline: local mode is the desktop
          // app, and the Account tab must behave the same in both modes.
          exibicao: null,
          usuarioTrocadoEm: null,
          criadaEm: Date.now(),
        };
      users.set(username, user);
      socket.user = user;
      socket.name = nomeVisivelDaContaLocal(user);
      registro.info("conta", `${message.type === "register" ? "account created" : "login"}: ${username}`, {
        ip: socket.ip,
      });
      send(socket, {
        type: "authenticated",
        name: socket.name,
        account: true,
        perfil: perfilLocal(user),
      });
      enviarGrupos(socket);
      return;
    }
    if (message.type === "guest") {
      const name = text(message.name, 20);
      if (name.length < 2)
        return send(socket, {
          type: "auth-error",
          message: "Informe um nome temporário com pelo menos 2 caracteres.",
        });
      socket.name = name;
      registro.info("conta", `visitante entrou: ${name}`, { ip: socket.ip });
      send(socket, { type: "authenticated", name, account: false });
      enviarGrupos(socket);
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
      send(socket, { type: "deslogado" });
      announceRooms();
      void anunciarPessoas();
      return;
    }
    // In-memory account identity. In server mode the accounts module answers these
    // two before the message reaches here.
    if (
      message.type === "conta:exibicao" ||
      message.type === "conta:usuario"
    ) {
      const user = socket.user;
      if (!user)
        return erroDeIdentidade(
          socket,
          message.type,
          "Entre com uma conta para mudar seus dados.",
          "credencial",
        );
      if (message.type === "conta:exibicao") {
        const exibicao = cleanDisplayName(message.exibicao);
        if (!exibicao)
          return erroDeIdentidade(
            socket,
            message.type,
            "O nome de exibição vai de 2 a 20 caracteres: letras, números, espaço, ponto, hífen ou sublinhado.",
          );
        const key = exibicao.toLowerCase();
        const ocupado = [...users.values()].some(
          (outro) =>
            outro !== user &&
            (outro.username === key ||
              (outro.exibicao ?? "").toLowerCase() === key),
        );
        if (ocupado)
          return erroDeIdentidade(
            socket,
            message.type,
            "Já existe alguém com esse nome.",
            "conflito",
          );
        user.exibicao = exibicao;
        registro.info("conta", `display name: ${user.username} → ${exibicao}`);
        aplicarNomeLocal(user);
        return;
      }
      const proximaEm = nextUsernameChange(
        { usuario_trocado_em: user.usuarioTrocadoEm, criada_em: user.criadaEm },
        { dias: trocaDeUsuarioDias, agora: Date.now() },
      );
      if (proximaEm)
        return erroDeIdentidade(
          socket,
          message.type,
          `O nome de usuário muda a cada ${trocaDeUsuarioDias} dias. ` +
            `Faltam ${daysUntil(proximaEm)} dia(s).`,
          "espera",
        );
      const usuario = text(message.usuario, 20).toLowerCase();
      if (!/^[a-z0-9_.-]{3,20}$/.test(usuario))
        return erroDeIdentidade(
          socket,
          message.type,
          "Use um nome de 3 a 20 caracteres, com letras, números, ponto, hífen ou sublinhado.",
        );
      if (usuario === user.username)
        return erroDeIdentidade(
          socket,
          message.type,
          "Esse já é o seu nome de usuário.",
        );
      // The current password, as in server mode: an open socket is not enough.
      if (String(message.senha ?? "") !== user.password)
        return erroDeIdentidade(
          socket,
          message.type,
          "Senha incorreta.",
          "credencial",
        );
      if (users.has(usuario))
        return erroDeIdentidade(
          socket,
          message.type,
          "Essa conta já existe nesta instância.",
          "conflito",
        );
      const mesmoNick = [...users.values()].some(
        (outro) =>
          outro !== user &&
          (outro.exibicao ?? "").toLowerCase() === usuario,
      );
      if (mesmoNick)
        return erroDeIdentidade(
          socket,
          message.type,
          "Alguém usa esse nome como exibição. Escolha outro.",
          "conflito",
        );
      users.delete(user.username);
      user.username = usuario;
      users.set(usuario, user);
      user.usuarioTrocadoEm = Date.now();
      registro.info("conta", `login changed to ${usuario}`, { ip: socket.ip });
      aplicarNomeLocal(user);
      return;
    }
    if (typeof message.type === "string" && message.type.startsWith("chat:")) {
      if (!chat)
        return send(socket, {
          type: "chat:erro",
          message: "O chat não está disponível neste servidor.",
        });
      // Only the type and room: the content of the messages does not go into the log.
      registro.info("chat", message.type, { sala: socket.roomCode, autor: socket.name });
      return void chat.onMessage(socket, message);
    }
    if (typeof message.type === "string" && message.type.startsWith("efeito:")) {
      if (!efeitos)
        return send(socket, {
          type: "error",
          message: "Os efeitos não estão disponíveis neste servidor.",
        });
      return void efeitos.aoMensagem(socket, message).catch((error) => {
        console.error("[efeitos]", error);
        send(socket, { type: "error", message: "Os efeitos falharam; tente de novo." });
      });
    }
    if (message.type === "create-room") return createRoom(socket, message);
    if (message.type === "join-room")
      return joinRoom(socket, message.code, message.password);
    if (message.type === "sala:permissoes")
      return enviarPermissoesDaSala(socket, message.code);
    if (message.type === "sala:permissao")
      return definirPermissaoDaSala(socket, message);
    if (message.type === "sala:herdar") return definirHerancaDaSala(socket, message);
    if (message.type === "sala:grupo:permissoes")
      return enviarPermissoesDoGrupo(socket, message);
    if (message.type === "sala:grupo:permissao")
      return definirPermissaoDoGrupo(socket, message);
    if (message.type === "sala:apagar") return apagarSala(socket, message);
    if (message.type === "sala:abrir") return abrirSalaDeTexto(socket, message);
    if (message.type === "sala:grupos") return enviarGrupos(socket);
    if (message.type === "sala:grupos:salvar") return definirGrupos(socket, message);
    if (message.type === "sala:pessoas") return enviarPessoas(socket, message);
    // Commands from bots that write to the channel — composer autocomplete. This is not
    // a permission check: anyone who can see the room can see its commands.
    if (message.type === "sala:comandos") {
      const code = text(message.code, 8).toUpperCase();
      const room = rooms.get(code);
      if (!room || !canInRoomDe(socket, "acessar", room.code))
        return send(socket, { type: "sala:comandos", code, bots: [] });
      const list = (await bots?.roomCommands?.(code)) ?? [];
      return send(socket, { type: "sala:comandos", code, bots: list });
    }
    // Clicking a button on a bot card becomes the `interaction.created` event in its
    // program. Only room members can click, and only a button the bot announced.
    if (message.type === "bot:action") {
      const code = text(message.sala, 8).toUpperCase();
      const target = String(message.bot ?? "").replace(/^bot:/, "");
      const action = String(message.action ?? "");
      const respond = (ok, error) =>
        send(socket, {
          type: "bot:action:resultado",
          bot: target,
          sala: code,
          action: action,
          ok,
          ...(error ? { erro: error } : {}),
        });
      const room = rooms.get(code);
      if (!socket.name) return respond(false, "Entre com um nome antes.");
      if (!room) return respond(false, "Sala não encontrada.");
      if (socket.roomCode !== room.code)
        return respond(false, "Você não está nesta sala.");
      if (!canInRoomDe(socket, "acessar", room.code))
        return respond(false, "Você não tem acesso a esta sala.");
      if (!room.members.has(`bot:${target}`))
        return respond(false, "O bot não está nesta sala.");
      if (!podeClicarNoBot(socket))
        return respond(false, "Calma: muitos cliques seguidos.");
      if (!bots?.trigger) return respond(false, "Os bots estão desligados.");
      const resultado = bots.trigger(target, {
        action: action,
        sala: room.code,
        autor: { id: socket.conta?.id ?? null, nome: socket.name },
      });
      if (!resultado?.ok)
        return respond(false, resultado?.erro ?? "O bot não respondeu.");
      registro.info("bot", `${socket.name} usou "${action}" do bot ${target} em ${code}`, {
        sala: code,
        bot: target,
      });
      return respond(true);
    }
    if (message.type === "presence") {
      socket.presence = {
        muted: Boolean(message.muted),
        screenSharing: Boolean(message.screenSharing),
        deafened: Boolean(message.deafened),
      };
      updateMember(socket, {
        ...socket.presence,
        name: socket.name,
      });
      // The sidebar shows the status of each participant in all rooms.
      announceRooms();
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
    if (message.type === "shake") return chamarAtencao(socket, message);
    if (message.type === "leave-room") return leaveRoom(socket);
  }
}

// Minimum interval between two "calls for attention" from the same participant: without this
// one client could make others' screens shake nonstop.
const ESPERA_DO_SHAKE_MS = 3000;

function chamarAtencao(socket, message) {
  if (!socket.roomCode) return;
  const now = Date.now();
  if (now - (socket.ultimoShake ?? 0) < ESPERA_DO_SHAKE_MS) return;
  socket.ultimoShake = now;

  const notice = { type: "shake", from: socket.id };
  if (message.to) {
    const target = sockets.get(text(message.to, 64));
    if (target && target.roomCode === socket.roomCode) send(target, notice);
    return;
  }
  // No recipient: everyone in the room, except the caller.
  for (const outro of sockets.values())
    if (outro !== socket && outro.roomCode === socket.roomCode)
      send(outro, notice);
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
  const websocket = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  websocket.on("connection", (socket, pedido) => handleConnection(socket, pedido));
  // The `upgrade` is routed by path: `/bots/gateway` belongs to the bots module, the
  // rest is the usual signaling. With `{ server }`, ws would handle everything and the
  // gateway would never see its own.
  server.on("upgrade", (pedido, socket, head) => {
    if (bots && bots.onUpgrade(pedido, socket, head)) return;
    websocket.handleUpgrade(pedido, socket, head, (ws) =>
      websocket.emit("connection", ws, pedido),
    );
  });
  // ws re-emits the HTTP server errors here. Without a listener, an EADDRINUSE became an
  // exception before `startVerticeServer` chose another port — the fallback never worked.
  // The server's own listener handles it.
  websocket.on("error", () => {});

  const batimento = setInterval(() => {
    const now = Date.now();
    for (const cliente of websocket.clients) {
      if (cliente.readyState !== 1) continue;
      // Three unanswered pings: the connection is dead, not just quiet.
      if (now - (cliente.ultimoSinal || now) > intervaloDePing * 3) {
        cliente.terminate();
        continue;
      }
      try {
        cliente.ping();
      } catch {
        /* socket fechando */
      }
      // In addition to the protocol ping, a real message: there are proxies that only count
      // data frames for idle time.
      send(cliente, { type: "ping" });
    }
  }, intervaloDePing);
  websocket.on("close", () => clearInterval(batimento));

  return { server, websocket, protocol: secure ? "https" : "http", batimento };
}

/**
 * The panel only starts with a port AND password; without a password, it warns and
 * continues without it.
 */
async function abrirAdmin() {
  const port = process.env.VERTICE_ADMIN_PORT;
  if (!port) return null;
  if (!process.env.VERTICE_ADMIN_SENHA) {
    registro.error("admin", "VERTICE_ADMIN_PORT set without VERTICE_ADMIN_SENHA: panel disabled");
    return null;
  }
  const admin = createAdmin({
    log: registro,
    installers,
    // The Bots tab only appears when the module is open; rooms feed the form.
    bots,
    rooms: () =>
      [...rooms.values()].map((room) => ({
        code: room.code,
        name: room.name,
        tipo: room.tipo ?? "voz",
      })),
    password: process.env.VERTICE_ADMIN_SENHA,
    allowedHosts: String(process.env.VERTICE_ADMIN_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean),
  });
  try {
    const { porta: portaAberta } = await admin.open({
      porta: Number(port),
      host: process.env.VERTICE_ADMIN_HOST || "127.0.0.1",
    });
    admin.port = portaAberta;
    return admin;
  } catch (erro) {
    registro.error("admin", `panel did not start: ${erro.message}`);
    return null;
  }
}

export async function startVerticeServer({
  port = defaultPort,
  host,
  fallbackToFreePort = false,
  chat: opcoesDoChat,
  auth,
} = {}) {
  const configDeContas = configuracaoDeContas(process.env, auth);
  await iniciarRegistro(opcoesDoChat?.dados);
  await iniciarContas({ dados: opcoesDoChat?.dados, config: configDeContas });
  if (configDeContas.modo === "local")
    registro.info("contas", "local mode: in-memory accounts; roles disabled");
  // Before chat: chat orphan cleanup uses the room list.
  await iniciarSalas(opcoesDoChat);
  await iniciarChat(opcoesDoChat);
  await iniciarBots(opcoesDoChat);
  await iniciarEfeitos(opcoesDoChat);
  const { server, websocket, protocol, batimento } = createVerticeServer();
  const admin = await abrirAdmin();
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
        // The panel, when open: `painel.porta` says where (useful in tests and in the
        // packaged app).
        painel: admin,
        port: activePort,
        url: `${protocol}://localhost:${activePort}`,
        close: () =>
          new Promise((done) => {
            clearInterval(batimento);
            admin?.fechar();
            for (const client of websocket.clients) client.terminate();
            websocket.close(() =>
              server.close(async () => {
                await contas?.close();
                contas = null;
                await salasDb?.close();
                salasDb = null;
                await chat?.close();
                chat = null;
                await efeitos?.close();
                efeitos = null;
                await bots?.close();
                bots = null;
                clearInterval(podaDosLogs);
                await registro.esvaziar();
                await persistenciaDoPainel?.close();
                persistenciaDoPainel = null;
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
function protegerProcesso() {
  process.on("uncaughtException", (error) =>
    console.error("Unhandled error:", error),
  );
  process.on("unhandledRejection", (error) =>
    console.error("Unhandled rejection:", error),
  );
  // `docker stop` sends SIGTERM: flush whatever is still in the log queue.
  for (const sinal of ["SIGTERM", "SIGINT"])
    process.on(sinal, () => {
      registro.esvaziar().finally(() => process.exit(0));
    });
}

if (executedDirectly) {
  protegerProcesso();
  startVerticeServer({ fallbackToFreePort: false })
    .then(({ url }) => console.log(`Vértice at ${url}`))
    .catch((error) => {
      console.error(`Could not start the server: ${error.message}`);
      process.exitCode = 1;
    });
}
