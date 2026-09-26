import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";

// O front-end vive em client/, ao lado deste arquivo: o servidor é o mesmo
// tanto para o navegador quanto para o app desktop. VERTICE_CLIENT_DIR permite
// apontar para outro lugar em uma hospedagem com layout diferente.
const root = process.env.VERTICE_CLIENT_DIR
  ? join(resolve(process.env.VERTICE_CLIENT_DIR), sep)
  : fileURLToPath(new URL("../client/", import.meta.url));
const defaultPort = Number(process.env.PORT || 8080);
const iceServers = parseIceServers();
const users = new Map();
const rooms = new Map();
const sockets = new Map();

function parseIceServers() {
  const fallback = [
    { urls: ["stun:stun.l.google.com:19302"] },
    { urls: ["stun:stun.cloudflare.com:3478"] },
  ];
  if (process.env.ICE_SERVERS_JSON) {
    try {
      const parsed = JSON.parse(process.env.ICE_SERVERS_JSON);
      if (Array.isArray(parsed) && parsed.length) return parsed;
      console.warn(
        "ICE_SERVERS_JSON deve ser uma lista não vazia; usando STUN padrão.",
      );
    } catch {
      console.warn(
        "ICE_SERVERS_JSON inválido; usando configuração automática de ICE.",
      );
    }
  }

  const turnUrls = String(process.env.TURN_URL || "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  const turnUser = String(process.env.TURN_USER || "").trim();
  const turnPassword = String(process.env.TURN_PASSWORD || "");
  if (turnUrls.length && turnUser && turnPassword) {
    return [
      ...fallback,
      { urls: turnUrls, username: turnUser, credential: turnPassword },
    ];
  }
  if (turnUrls.length || turnUser || turnPassword) {
    console.warn(
      "TURN incompleto; defina TURN_URL, TURN_USER e TURN_PASSWORD juntos.",
    );
  }
  return fallback;
}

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
const permanentRooms = new Set(defaultRooms.map((room) => room.code));
for (const room of defaultRooms)
  rooms.set(room.code, { ...room, owner: null, members: new Map() });

// Todo campo que vem do cliente passa por aqui: um `message.code` numérico
// derrubava o processo inteiro em `String.replace`.
function text(value, max = 64) {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

function send(socket, message) {
  if (socket.readyState === 1) socket.send(JSON.stringify(message));
}

function roomList() {
  return [...rooms.values()].map(
    ({ code, name, description, icon, members }) => ({
      code,
      name,
      description,
      icon,
      count: members.size,
    }),
  );
}

function announceRooms() {
  for (const client of sockets.values())
    send(client, { type: "rooms", rooms: roomList() });
}

function leaveRoom(socket, { announce = true } = {}) {
  if (!socket.roomCode) return;
  const room = rooms.get(socket.roomCode);
  socket.roomCode = null;
  if (!room) return;
  room.members.delete(socket.id);
  broadcast(room, { type: "peer-left", id: socket.id });
  // Sala criada por usuário e agora vazia: some da lista em vez de acumular.
  if (!permanentRooms.has(room.code) && room.members.size === 0)
    rooms.delete(room.code);
  if (announce) announceRooms();
}

function broadcast(room, message, exceptId = null) {
  for (const member of room.members.values())
    if (member.id !== exceptId) send(member.socket, message);
}

function roomSnapshot(room, socket) {
  return [...room.members.values()]
    .filter((member) => member.id !== socket.id)
    .map(({ id, name, account, muted, screenSharing, deafened }) => ({
      id,
      name,
      account,
      muted,
      screenSharing,
      deafened,
    }));
}

function createRoom(socket, requestedName) {
  const code = (text(requestedName, 32) || randomBytes(3).toString("hex"))
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 8);
  if (!code || rooms.has(code))
    return send(socket, {
      type: "error",
      message: "Esse código de sala já está em uso.",
    });
  rooms.set(code, {
    code,
    name: "Nova sala",
    description: "sala privada por convite",
    icon: "✦",
    owner: socket.user?.id || null,
    members: new Map(),
  });
  send(socket, { type: "room-created", code });
  // Entrar já: uma sala sem membros nunca seria limpa e ficaria na lista.
  joinRoom(socket, code);
}

function joinRoom(socket, code) {
  const normalizedCode = text(code, 8).toUpperCase();
  const room = rooms.get(normalizedCode);
  if (!room)
    return send(socket, {
      type: "error",
      message: "Sala não encontrada. Confira o código.",
    });
  leaveRoom(socket, { announce: false });
  socket.roomCode = normalizedCode;
  // Quem troca de sala com o microfone aberto continua aberto para os novos
  // colegas; antes o servidor forçava `muted: true` e todos o viam mudo.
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
      },
    },
    socket.id,
  );
}

// Só o front-end é público: a raiz do projeto também guarda server.js,
// package.json e um eventual .env, que não podem vazar pela rede local.
const publicFiles = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/app.js", "app.js"],
  ["/styles.css", "styles.css"],
  ["/fonts.css", "fonts.css"],
  ["/mix-minus.js", "mix-minus.js"],
]);

// As fontes são vários arquivos com nomes que mudam quando a família muda;
// liberar a pasta inteira (só .woff2) evita ter que listar um por um.
function arquivoDeFonte(requestPath) {
  return /^\/fonts\/[A-Za-z0-9._-]+\.woff2$/.test(requestPath)
    ? requestPath.slice(1)
    : null;
}

const mimeTypes = {
  ".woff2": "font/woff2",
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
};

const requestHandler = async (request, response) => {
  const requestPath = new URL(request.url, `http://${request.headers.host}`)
    .pathname;
  const relativePath =
    publicFiles.get(requestPath) || arquivoDeFonte(requestPath);
  if (!relativePath) return response.writeHead(404).end("Not found");
  const filePath = normalize(join(root, relativePath));
  if (!filePath.startsWith(root))
    return response.writeHead(403).end("Forbidden");
  try {
    const data = await readFile(filePath);
    const tipo = mimeTypes[extname(filePath)] || "application/octet-stream";
    // charset só faz sentido em texto; em fonte binária é ruído.
    response.writeHead(200, {
      "Content-Type": tipo.startsWith("text/") || tipo.endsWith("javascript")
        ? `${tipo}; charset=utf-8`
        : tipo,
    });
    response.end(data);
  } catch {
    response.writeHead(404).end("Not found");
  }
};

function handleConnection(socket) {
  socket.id = randomUUID();
  socket.presence = { muted: true, screenSharing: false };
  sockets.set(socket.id, socket);
  socket.on("error", (error) =>
    console.error("Socket com erro:", error.message),
  );
  // O cliente precisa saber o próprio id para não se tratar como um peer remoto.
  send(socket, { type: "session", id: socket.id });
  send(socket, { type: "ice-config", servers: iceServers });
  send(socket, { type: "rooms", rooms: roomList() });

  socket.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return send(socket, { type: "error", message: "Mensagem inválida." });
    }
    // Uma mensagem malformada não pode derrubar o servidor inteiro.
    try {
      handleClientMessage(socket, message);
    } catch (error) {
      console.error("Mensagem rejeitada:", error);
      send(socket, { type: "error", message: "Não entendi essa mensagem." });
    }
  });
  socket.on("close", () => {
    leaveRoom(socket);
    sockets.delete(socket.id);
  });
}

function handleClientMessage(socket, message) {
  {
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
      )
        return send(socket, {
          type: "auth-error",
          message: "Nome ou senha incorretos.",
        });
      const user = existing || { id: randomUUID(), username, password };
      users.set(username, user);
      socket.user = user;
      socket.name = username;
      send(socket, { type: "authenticated", name: username, account: true });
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
      send(socket, { type: "authenticated", name, account: false });
      return;
    }
    // Daqui para baixo tudo exige identidade: sem isso entravam membros
    // anônimos, que os outros viam como "undefined".
    if (!socket.name)
      return send(socket, {
        type: "error",
        message: "Entre com um nome antes de usar as salas.",
      });
    if (message.type === "create-room") return createRoom(socket, message.code);
    if (message.type === "join-room") return joinRoom(socket, message.code);
    if (message.type === "presence") {
      socket.presence = {
        muted: Boolean(message.muted),
        screenSharing: Boolean(message.screenSharing),
        deafened: Boolean(message.deafened),
      };
      return updateMember(socket, {
        ...socket.presence,
        name: socket.name,
      });
    }
    if (message.type === "signal") {
      // Fora de uma sala `roomCode` é null nos dois lados, e `null === null`
      // deixava qualquer socket injetar sinalização em qualquer outro.
      if (!socket.roomCode) return;
      const target = sockets.get(text(message.to, 64));
      if (target && target.roomCode === socket.roomCode)
        send(target, {
          type: "signal",
          from: socket.id,
          signal: message.signal,
        });
      return;
    }
    if (message.type === "leave-room") return leaveRoom(socket);
  }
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
  const websocket = new WebSocketServer({ server });
  websocket.on("connection", handleConnection);
  return { server, websocket, protocol: secure ? "https" : "http" };
}

export function startVerticeServer({
  port = defaultPort,
  host,
  fallbackToFreePort = false,
} = {}) {
  const { server, websocket, protocol } = createVerticeServer();
  return new Promise((resolve, reject) => {
    let retried = false;
    server.on("error", (error) => {
      if (error.code === "EADDRINUSE" && fallbackToFreePort && !retried) {
        retried = true;
        console.warn(`Porta ${port} ocupada; escolhendo uma porta livre.`);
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
        port: activePort,
        url: `${protocol}://localhost:${activePort}`,
        close: () =>
          new Promise((done) => {
            for (const client of websocket.clients) client.terminate();
            websocket.close(() => server.close(() => done()));
          }),
      });
    });
    server.listen(port, host);
  });
}

const executedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (executedDirectly) {
  startVerticeServer({ fallbackToFreePort: false })
    .then(({ url }) => console.log(`Vértice em ${url}`))
    .catch((error) => {
      console.error(`Não foi possível iniciar o servidor: ${error.message}`);
      process.exitCode = 1;
    });
}
