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
import { criarChat } from "./chat/index.js";
import { criarEfeitos } from "./efeitos/index.js";
import { criarAdmin } from "./admin/admin.js";
import { criarInstaladores } from "./admin/instaladores.js";
import { abrirPersistencia } from "./admin/persistencia.js";
import { criarRegistro } from "./admin/registro.js";
import { criarArmazenamentoEmDisco } from "./chat/armazenamento.js";
import { criarArmazenamentoS3 } from "./chat/armazenamento-s3.js";
import { criarBuscadorDePrevia } from "./chat/previa.js";

const fallbackIceServers = [
  {
    urls: ["stun:stun.l.google.com:19302"],
  },
  { urls: ["stun:stun.cloudflare.com:3478"] },
];

// A Cloudflare emite credenciais de TURN de curta duração: é preciso pedi-las
// à API dela, e não basta colar uma URL fixa. Guardamos o resultado até perto
// do vencimento — pedir a cada conexão gastaria uma chamada por pessoa que
// entra, e a credencial vale para todas.
const TTL_DA_CLOUDFLARE = Number(process.env.CLOUDFLARE_TURN_TTL || 86400);
const BASE_DA_CLOUDFLARE =
  process.env.CLOUDFLARE_TURN_BASE || "https://rtc.live.cloudflare.com/v1";
let credencialDaCloudflare = null;

/**
 * A porta 53 vem na resposta da Cloudflare, mas os navegadores a bloqueiam: a
 * URL fica esperando até estourar o tempo. Tirá-la evita candidatos que só
 * atrasam a conexão.
 */
function semPortasBloqueadas(servidores) {
  return servidores.map((servidor) => {
    const urls = []
      .concat(servidor.urls ?? [])
      .filter((url) => !/:53(\?|$)/.test(String(url)));
    return { ...servidor, urls };
  });
}

async function turnDaCloudflare() {
  const chave = process.env.CLOUDFLARE_TURN_KEY_ID;
  const token = process.env.CLOUDFLARE_TURN_API_TOKEN;
  // Uma das duas sozinha não serve; exigir as duas evita uma chamada que já
  // nasce recusada.
  if (!chave || !token) return null;

  if (credencialDaCloudflare && Date.now() < credencialDaCloudflare.vence)
    return credencialDaCloudflare.servidores;

  const resposta = await fetch(
    `${BASE_DA_CLOUDFLARE}/turn/keys/${chave}/credentials/generate-ice-servers`,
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

  // A resposta vem embrulhada: { iceServers: [...] }. Devolver o embrulho
  // inteiro entregaria ao navegador um objeto onde ele espera uma lista.
  const corpo = await resposta.json();
  const servidores = Array.isArray(corpo?.iceServers)
    ? corpo.iceServers
    : corpo?.iceServers
      ? [corpo.iceServers]
      : null;
  if (!servidores?.length)
    throw new Error("a Cloudflare respondeu sem servidores de ICE");

  const limpos = semPortasBloqueadas(servidores);
  // Renova antes do fim: credencial vencida no meio de uma chamada derruba a
  // retransmissão.
  credencialDaCloudflare = {
    servidores: limpos,
    vence: Date.now() + Math.max(TTL_DA_CLOUDFLARE - 300, 60) * 1000,
  };
  return limpos;
}

/**
 * Ordem de precedência: Cloudflare (quando configurada), depois uma lista
 * explícita em ICE_SERVERS_JSON, depois um TURN próprio, e por fim só STUN.
 *
 * Nenhum caminho pode devolver vazio: sem lista de ICE o navegador nem tenta
 * conectar.
 */
export async function getIceServers() {
  try {
    const cloudflare = await turnDaCloudflare();
    if (cloudflare) return cloudflare;
  } catch (erro) {
    // Falhar aqui não pode derrubar a chamada: seguimos para as outras opções.
    console.warn(`TURN da Cloudflare indisponível: ${erro.message}`);
  }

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

  if (turnUrls.length && turnUser && turnPassword)
    return [
      ...fallbackIceServers,
      { urls: turnUrls, username: turnUser, credential: turnPassword },
    ];

  if (turnUrls.length || turnUser || turnPassword)
    console.warn(
      "TURN incompleto; defina TURN_URL, TURN_USER e TURN_PASSWORD juntos.",
    );

  return fallbackIceServers;
}

// O front-end vive em client/, ao lado deste arquivo: o servidor é o mesmo
// tanto para o navegador quanto para o app desktop. VERTICE_CLIENT_DIR permite
// apontar para outro lugar em uma hospedagem com layout diferente.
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
// Sem tráfego, proxies e NATs derrubam a conexão por inatividade (o padrão do
// nginx é 60 s). Numa conversa parada isso fazia o participante "sair e voltar
// sozinho". O batimento mantém o canal vivo e detecta quem morreu de verdade.
const intervaloDePing = Number(process.env.VERTICE_PING_MS || 25000);

// Quando a sinalização cai, a conexão de mídia entre os navegadores continua
// viva. Por isso a vaga na sala é guardada por um tempo: se a pessoa voltar
// dentro dele, ninguém é avisado de saída e a chamada segue sem piscar.
const tempoDeRetomada = Number(process.env.VERTICE_RETOMADA_MS || 20000);
const sessoes = new Map();

// O chat é um módulo à parte (server/chat/). Daqui ele vê só esta porta — não
// o mapa de salas — e o servidor o chama por três ganchos: mensagens `chat:*`,
// rotas `/chat/` e sala removida. Sem chat (falhou ao iniciar), a voz segue.
let chat = null;
const portaDasSalas = {
  salaDe: (socket) => socket.roomCode ?? null,
  membros: (codigo) =>
    [...(rooms.get(codigo)?.members.values() ?? [])].map((membro) => membro.socket),
  enviar: (socket, mensagem) => send(socket, mensagem),
  socketPorToken: (token) =>
    [...sockets.values()].find((socket) => socket.token === token) ?? null,
  salasExistentes: () => [...rooms.keys()],
  salaProtegida: (codigo) => Boolean(rooms.get(codigo)?.senha),
};

// Painel global de efeitos sonoros (server/efeitos/). Sem ele, o resto segue.
let efeitos = null;

async function iniciarEfeitos({ dados } = {}) {
  if (efeitos) return;
  try {
    // Com o MinIO configurado, o áudio vai para a seção `efeitos/` do bucket
    // (o chat usa `chat/`, os instaladores `instaladores/`).
    const armazenamento = process.env.VERTICE_CHAT_S3_ENDPOINT
      ? criarArmazenamentoS3({
          endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
          bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
          usuario: process.env.VERTICE_CHAT_S3_USUARIO,
          senha: process.env.VERTICE_CHAT_S3_SENHA,
          prefixo: process.env.VERTICE_EFEITOS_S3_PREFIXO || "efeitos/",
        })
      : null;
    efeitos = await criarEfeitos({
      armazenamento,
      salas: portaDasSalas,
      todos: () => [...sockets.values()].filter((socket) => socket.name),
      dados: pastaDeDados(dados),
      databaseUrl: process.env.DATABASE_URL || undefined,
    });
  } catch (erro) {
    console.error("Efeitos indisponíveis; a voz segue sem eles:", erro.message);
  }
}

function lerDias(bruto) {
  const dias = Number(bruto);
  // Vazio, zero ou inválido: permanente.
  return Number.isFinite(dias) && dias > 0 ? dias : null;
}

// Tudo o que acontece vira evento aqui; o painel administrativo lê deste
// registro. Antes de `iniciarRegistro` ele só guarda em memória; depois, também
// no banco (Postgres com DATABASE_URL, senão SQLite).
let registro = criarRegistro();
let instaladores = null;
let persistenciaDoPainel = null;
let podaDosLogs = null;
let consoleCapturado = false;

const pastaDeDados = (dados) => process.env.VERTICE_CHAT_DADOS || dados || join(process.cwd(), "dados");

async function iniciarRegistro(dados) {
  const pasta = pastaDeDados(dados);
  // O que o servidor já escreve em console.* (avisos, erros) entra junto.
  if (!consoleCapturado) {
    consoleCapturado = true;
    registro.capturarConsole(console);
  }
  const maxBytes = (Number(process.env.VERTICE_INSTALADOR_MAX_MB) || 1024) * 1024 * 1024;
  try {
    persistenciaDoPainel = await abrirPersistencia({
      url: process.env.DATABASE_URL || undefined,
      arquivo: join(pasta, "admin.sqlite"),
    });
    await registro.usarPersistencia(persistenciaDoPainel.logs);
    // Histórico que cresce sem fim vira problema: guarda os últimos N dias.
    const dias = Number(process.env.VERTICE_LOG_DIAS) || 30;
    const podar = () => persistenciaDoPainel?.logs.podar(Date.now() - dias * 86_400_000).catch(() => {});
    await podar();
    podaDosLogs = setInterval(podar, 60 * 60 * 1000);
    podaDosLogs.unref();
    // Os arquivos vão para o mesmo bucket do chat, em outro prefixo (a faxina
    // de órfãos do chat só olha o dele).
    const armazenamento = process.env.VERTICE_CHAT_S3_ENDPOINT
      ? criarArmazenamentoS3({
          endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
          bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
          usuario: process.env.VERTICE_CHAT_S3_USUARIO,
          senha: process.env.VERTICE_CHAT_S3_SENHA,
          prefixo: process.env.VERTICE_INSTALADOR_S3_PREFIXO || "instaladores/",
        })
      : criarArmazenamentoEmDisco(join(pasta, "instaladores"));
    instaladores = criarInstaladores({ armazenamento, catalogo: persistenciaDoPainel.catalogo, maxBytes });
  } catch (erro) {
    // Sem banco, o painel ainda funciona: histórico em memória, instaladores
    // em disco. Só não sobrevivem a recriar o container.
    registro.erro("admin", `banco do painel indisponível; usando disco e memória: ${erro.message}`);
    persistenciaDoPainel = null;
    instaladores = criarInstaladores({ pasta: join(pasta, "instaladores"), maxBytes });
  }
}

async function iniciarChat({ dados } = {}) {
  if (chat) return;
  try {
    chat = await criarChat({
      salas: portaDasSalas,
      // A variável de ambiente, quando existe, vence o padrão de quem chama
      // (o app desktop passa a pasta de dados dele).
      dados: pastaDeDados(dados),
      databaseUrl: process.env.DATABASE_URL || undefined,
      dias: lerDias(process.env.VERTICE_CHAT_DIAS),
      maxMb: Number(process.env.VERTICE_CHAT_MAX_MB) || 100,
      // Com endpoint, os arquivos vão para o MinIO; sem, para a pasta `dados`.
      s3: {
        endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
        bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
        usuario: process.env.VERTICE_CHAT_S3_USUARIO,
        senha: process.env.VERTICE_CHAT_S3_SENHA,
        // Um prefixo por banco: na partida, o que estiver no prefixo e o banco
        // não conhecer é apagado como órfão.
        prefixo: process.env.VERTICE_CHAT_S3_PREFIXO || "chat/",
      },
      // Prévia de links (o servidor busca a página, com proteção contra a rede
      // interna). VERTICE_CHAT_PREVIAS=0 desliga.
      buscarPrevia: process.env.VERTICE_CHAT_PREVIAS === "0" ? null : criarBuscadorDePrevia(),
    });
  } catch (erro) {
    console.error("Chat indisponível; a voz segue sem ele:", erro.message);
  }
}

/** Sala criada por usuário e agora vazia some — e o chat dela junto. */
function removerSeVazia(room) {
  if (permanentRooms.has(room.code) || room.members.size > 0) return;
  rooms.delete(room.code);
  chat?.aoSalaRemovida(room.code);
}

// Handshake. O número do protocolo sobe quando uma mudança quebra a conversa
// entre as duas pontas; a versão é só para leitura humana. Cliente e servidor
// carregam o mesmo número, cada um no seu pacote — é exatamente por isso que
// ele precisa ser conferido em vez de presumido.
const PROTOCOLO = 1;
// No repositório a versão está no package.json da raiz; no pacote de
// hospedagem só existe o do próprio servidor, ao lado deste arquivo. Ler um só
// dos dois fazia o servidor cair na largada em produção.
const VERSAO = (() => {
  for (const caminho of ["../package.json", "./package.json"]) {
    try {
      const { version } = JSON.parse(
        readFileSync(new URL(caminho, import.meta.url), "utf8"),
      );
      // Um package.json sem versão (o mínimo que a imagem Docker escreve) não
      // serve: seguir para o próximo em vez de anunciar "undefined".
      if (version) return version;
    } catch {
      /* tenta o próximo */
    }
  }
  return "desconhecida";
})();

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
  if (socket.readyState !== 1) return;
  try {
    socket.send(JSON.stringify(message));
  } catch (error) {
    // O socket pode fechar entre a checagem e o envio. Sem este try, o erro
    // sobe pelo temporizador do batimento e derruba o servidor inteiro — aí
    // sim todo mundo cai de uma vez.
    console.error("Envio falhou:", error.message);
  }
}

// A senha da sala nunca é guardada como texto: se alguém ler a memória ou um
// despejo do processo, ainda assim não sai daqui uma senha utilizável.
function protegerSenha(senha) {
  const sal = randomBytes(16);
  return { sal, chave: scryptSync(senha, sal, 32) };
}

function senhaConfere(protecao, tentativa) {
  if (!protecao) return true;
  const chave = scryptSync(String(tentativa ?? ""), protecao.sal, 32);
  return timingSafeEqual(chave, protecao.chave);
}

function roomList() {
  return [...rooms.values()].map(
    ({ code, name, description, icon, members, senha }) => ({
      code,
      name,
      description,
      icon,
      count: members.size,
      // Só o fato de ter senha é público; a senha em si nunca sai do servidor.
      protegida: Boolean(senha),
      // Quem está na sala, para a barra lateral — menos nas salas com senha:
      // ali só a quantidade é pública, como sempre foi.
      participantes: senha
        ? []
        : [...members.values()].map(({ id, name, account, muted, screenSharing, deafened }) => ({
            id,
            name,
            account: Boolean(account),
            muted: Boolean(muted),
            screenSharing: Boolean(screenSharing),
            deafened: Boolean(deafened),
          })),
    }),
  );
}

// Remove de vez quem não voltou a tempo.
function encerrarSessao(token) {
  const sessao = sessoes.get(token);
  if (!sessao) return;
  sessoes.delete(token);
  clearTimeout(sessao.relogio);
  const room = rooms.get(sessao.roomCode);
  if (!room || !room.members.has(sessao.id)) return;
  room.members.delete(sessao.id);
  broadcast(room, { type: "peer-left", id: sessao.id });
  removerSeVazia(room);
  announceRooms();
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
  registro.info("sala", `${socket.name} saiu de ${room.code}`, { sala: room.code, id: socket.id });
  broadcast(room, { type: "peer-left", id: socket.id });
  // Sala criada por usuário e agora vazia: some da lista em vez de acumular.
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
    .map(({ id, name, account, muted, screenSharing, deafened }) => ({
      id,
      name,
      account,
      muted,
      screenSharing,
      deafened,
    }));
}

function createRoom(socket, requestedName, senha) {
  const code = (text(requestedName, 32) || randomBytes(3).toString("hex"))
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 8);
  if (!code || rooms.has(code))
    return send(socket, {
      type: "error",
      message: "Esse código de sala já está em uso.",
    });
  const limpa = String(senha ?? "");
  if (limpa && limpa.length < 4)
    return send(socket, {
      type: "error",
      message: "A senha da sala precisa de 4 caracteres ou mais.",
    });
  rooms.set(code, {
    code,
    name: "Nova sala",
    description: limpa ? "sala com senha" : "sala privada por convite",
    icon: limpa ? "🔒" : "✦",
    owner: socket.user?.id || null,
    senha: limpa ? protegerSenha(limpa) : null,
    members: new Map(),
  });
  registro.info("sala", `${socket.name} criou ${code}${limpa ? " (com senha)" : ""}`, { sala: code });
  send(socket, { type: "room-created", code, protegida: Boolean(limpa) });
  // Entrar já: uma sala sem membros nunca seria limpa e ficaria na lista.
  joinRoom(socket, code, limpa);
}

function joinRoom(socket, code, senha) {
  const normalizedCode = text(code, 8).toUpperCase();
  const room = rooms.get(normalizedCode);
  if (!room)
    return send(socket, {
      type: "error",
      message: "Sala não encontrada. Confira o código.",
    });
  if (room.senha && !senhaConfere(room.senha, senha)) {
    // Um tipo próprio, e não um erro genérico: é assim que o cliente sabe
    // pedir a senha em vez de só mostrar um aviso.
    const errada = senha !== undefined && senha !== null && senha !== "";
    if (errada) registro.aviso("sala", `senha errada na sala ${room.code}: ${socket.name}`, { sala: room.code, ip: socket.ip });
    return send(socket, {
      type: "senha-necessaria",
      code: room.code,
      tentativaErrada: errada,
    });
  }
  leaveRoom(socket, { announce: false });
  socket.roomCode = normalizedCode;
  registro.info("sala", `${socket.name} entrou em ${normalizedCode}`, {
    sala: normalizedCode,
    id: socket.id,
    pessoas: room.members.size + 1,
  });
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
      protegida: Boolean(room.senha),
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

// client/dist é a build do front-end: tudo lá dentro é público por
// construção. O que não pode vazar (server.js, .env, package.json) mora fora
// dela, então basta impedir a saída do diretório e servir só tipos conhecidos.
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

// O cliente é uma página só: qualquer rota sem extensão devolve o index para
// que o app resolva a navegação (um link de convite, por exemplo).
function caminhoDoArquivo(requestPath) {
  if (requestPath === "/" || !extname(requestPath)) return "index.html";
  try {
    return decodeURIComponent(requestPath).slice(1);
  } catch {
    return null; // percentual malformado: não é caminho que exista aqui
  }
}

/** Quem está do outro lado: atrás do Cloudflare/proxy vale o cabeçalho dele. */
function ipDoPedido(pedido) {
  return (
    pedido.headers["cf-connecting-ip"] ||
    String(pedido.headers["x-forwarded-for"] ?? "").split(",")[0].trim() ||
    pedido.socket?.remoteAddress ||
    "?"
  );
}

const requestHandler = async (request, response) => {
  if (request.url?.startsWith("/chat/")) {
    if (chat && (await chat.aoHttp(request, response))) return;
    return response.writeHead(chat ? 404 : 503).end();
  }
  if (request.url?.startsWith("/efeitos")) {
    if (efeitos) {
      try {
        if (await efeitos.aoHttp(request, response)) return;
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
  if (requestPath === "/api/downloads") {
    response.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return response.end(
      JSON.stringify(instaladores ? await instaladores.publicos() : { versao: null, links: [] }),
    );
  }
  const baixar = /^\/baixar\/([\w-]+)\/[^/]+$/.exec(requestPath);
  if (baixar) {
    const arquivo = await instaladores?.abrir(baixar[1]);
    if (!arquivo) return response.writeHead(404).end("Not found");
    const { entrada, fluxo } = arquivo;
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
    // charset só faz sentido em texto; em fonte binária é ruído.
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

/** Encerra a conexão dizendo por quê, para o cliente poder mostrar o motivo. */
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
      /* já fechou */
    }
  }, 50);
}

function handleConnection(socket, pedido) {
  socket.id = randomUUID();
  socket.ip = pedido ? ipDoPedido(pedido) : "?";
  registro.info("conexao", "conexão aberta", { id: socket.id, ip: socket.ip });
  socket.ultimoSinal = Date.now();
  // O pong do protocolo é automático em qualquer navegador, inclusive em
  // clientes de versões antigas. Exigir resposta no nível do aplicativo
  // desconectaria justamente quem ainda não tem o código novo.
  socket.on("pong", () => {
    socket.ultimoSinal = Date.now();
  });
  socket.presence = { muted: true, screenSharing: false };
  sockets.set(socket.id, socket);
  socket.on("error", (error) =>
    console.error("Socket com erro:", error.message),
  );
  // Primeira mensagem, sempre: é ela que prova que do outro lado tem um
  // servidor Vértice, e não um site qualquer que respondeu à conexão.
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
    // Uma mensagem malformada não pode derrubar o servidor inteiro.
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
        registro.info("conexao", "cliente apresentado", {
          id: socket.id,
          versao: message.versao,
          protocolo: message.protocolo,
        });
        // Só depois do aperto de mão o cliente ganha identidade e a lista de
        // salas: antes disso não há com quem conversar.
        socket.token = randomUUID();
        send(socket, { type: "session", id: socket.id, token: socket.token });
        send(socket, { type: "ice-config", servers: await getIceServers() });
        send(socket, { type: "rooms", rooms: roomList() });
        return;
      }
      handleClientMessage(socket, message);
    } catch (error) {
      console.error("Mensagem rejeitada:", error);
      send(socket, { type: "error", message: "Não entendi essa mensagem." });
    }
  });
  socket.on("close", () => {
    registro.info("conexao", `conexão fechada${socket.name ? `: ${socket.name}` : ""}`, {
      id: socket.id,
      ip: socket.ip,
    });
    sockets.delete(socket.id);
    chat?.aoDesconectar(socket);
    // Guarda a vaga: quem cair e voltar em seguida retoma a mesma identidade.
    if (socket.name && socket.roomCode) {
      const token = socket.token;
      const sessao = {
        token,
        id: socket.id,
        name: socket.name,
        user: socket.user,
        presence: socket.presence,
        roomCode: socket.roomCode,
        expira: Date.now() + tempoDeRetomada,
      };
      sessao.relogio = setTimeout(() => encerrarSessao(token), tempoDeRetomada);
      sessoes.set(token, sessao);
      return;
    }
    leaveRoom(socket);
  });
}

function handleClientMessage(socket, message) {
  {
    // Resposta ao batimento: não exige identidade nem faz mais nada.
    if (message.type === "pong") return;
    // Eco para o medidor de latência: devolve o carimbo do cliente sem tocar
    // nele. Quem mede é o cliente, porque só ele sabe quando mandou — relógios
    // de máquinas diferentes não são comparáveis. Fica antes da exigência de
    // nome: a medição começa no aperto de mão, e o erro virava o aviso "Entre
    // com um nome" em toda abertura do app.
    if (message.type === "eco")
      return send(socket, { type: "eco", t: message.t });

    if (message.type === "retomar") {
      const sessao = sessoes.get(text(message.token, 64));
      const room = sessao && rooms.get(sessao.roomCode);
      const membro = room?.members.get(sessao.id);
      if (!sessao || !membro) return send(socket, { type: "retomada-falhou" });

      clearTimeout(sessao.relogio);
      sessoes.delete(sessao.token);
      // Reassume a identidade antiga: para os outros, nada aconteceu.
      sockets.delete(socket.id);
      socket.id = sessao.id;
      socket.name = sessao.name;
      socket.user = sessao.user;
      socket.presence = sessao.presence;
      socket.roomCode = sessao.roomCode;
      socket.token = randomUUID();
      sockets.set(socket.id, socket);
      membro.socket = socket;
      send(socket, {
        type: "retomado",
        id: socket.id,
        token: socket.token,
        name: socket.name,
        account: Boolean(socket.user),
        room: {
          code: room.code,
          name: room.name,
          description: room.description,
          icon: room.icon,
          protegida: Boolean(room.senha),
        },
        peers: roomSnapshot(room, socket),
      });
      send(socket, { type: "rooms", rooms: roomList() });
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
        registro.aviso("conta", `login recusado: ${username}`, { ip: socket.ip });
        return send(socket, {
          type: "auth-error",
          message: "Nome ou senha incorretos.",
        });
      }
      const user = existing || { id: randomUUID(), username, password };
      users.set(username, user);
      socket.user = user;
      socket.name = username;
      registro.info("conta", `${message.type === "register" ? "conta criada" : "login"}: ${username}`, {
        ip: socket.ip,
      });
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
      registro.info("conta", `visitante entrou: ${name}`, { ip: socket.ip });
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
    if (typeof message.type === "string" && message.type.startsWith("chat:")) {
      if (!chat)
        return send(socket, {
          type: "chat:erro",
          message: "O chat não está disponível neste servidor.",
        });
      // Só o tipo e a sala: o conteúdo das mensagens não vai para o registro.
      registro.info("chat", message.type, { sala: socket.roomCode, autor: socket.name });
      return void chat.aoMensagem(socket, message);
    }
    if (typeof message.type === "string" && message.type.startsWith("efeito:")) {
      if (!efeitos)
        return send(socket, {
          type: "error",
          message: "Os efeitos não estão disponíveis neste servidor.",
        });
      return void efeitos.aoMensagem(socket, message).catch((erro) => {
        console.error("[efeitos]", erro);
        send(socket, { type: "error", message: "Os efeitos falharam; tente de novo." });
      });
    }
    if (message.type === "create-room")
      return createRoom(socket, message.code, message.password);
    if (message.type === "join-room")
      return joinRoom(socket, message.code, message.password);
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
      // A barra lateral mostra o estado de cada participante de todas as salas.
      announceRooms();
      return;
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
    if (message.type === "shake") return chamarAtencao(socket, message);
    if (message.type === "leave-room") return leaveRoom(socket);
  }
}

// Intervalo mínimo entre dois "chamar atenção" do mesmo participante: sem isso
// um cliente poderia fazer a tela dos outros tremer sem parar.
const ESPERA_DO_SHAKE_MS = 3000;

function chamarAtencao(socket, message) {
  if (!socket.roomCode) return;
  const agora = Date.now();
  if (agora - (socket.ultimoShake ?? 0) < ESPERA_DO_SHAKE_MS) return;
  socket.ultimoShake = agora;

  const aviso = { type: "shake", from: socket.id };
  if (message.to) {
    const alvo = sockets.get(text(message.to, 64));
    if (alvo && alvo.roomCode === socket.roomCode) send(alvo, aviso);
    return;
  }
  // Sem destinatário: todos da sala, menos quem chamou.
  for (const outro of sockets.values())
    if (outro !== socket && outro.roomCode === socket.roomCode)
      send(outro, aviso);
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
  // Arquivos do chat vão por HTTP; aqui só passam mensagens pequenas. O padrão
  // do ws (100 MiB) deixava qualquer um encher a memória do servidor.
  const websocket = new WebSocketServer({ server, maxPayload: 1024 * 1024 });
  websocket.on("connection", (socket, pedido) => handleConnection(socket, pedido));
  // O ws reemite aqui os erros do servidor HTTP. Sem ouvinte, um EADDRINUSE
  // virava exceção antes de `startVerticeServer` escolher outra porta — o
  // fallback nunca funcionava. Quem trata é o ouvinte do próprio servidor.
  websocket.on("error", () => {});

  const batimento = setInterval(() => {
    const agora = Date.now();
    for (const cliente of websocket.clients) {
      if (cliente.readyState !== 1) continue;
      // Três batidas sem resposta: a conexão está morta, não só quieta.
      if (agora - (cliente.ultimoSinal || agora) > intervaloDePing * 3) {
        cliente.terminate();
        continue;
      }
      try {
        cliente.ping();
      } catch {
        /* socket fechando */
      }
      // Além do ping do protocolo, uma mensagem de verdade: há proxies que só
      // contam quadros de dados para o tempo de inatividade.
      send(cliente, { type: "ping" });
    }
  }, intervaloDePing);
  websocket.on("close", () => clearInterval(batimento));

  return { server, websocket, protocol: secure ? "https" : "http", batimento };
}

/** O painel só sobe com porta E senha; sem senha, avisa e segue sem ele. */
async function abrirAdmin() {
  const porta = process.env.VERTICE_ADMIN_PORT;
  if (!porta) return null;
  if (!process.env.VERTICE_ADMIN_SENHA) {
    registro.erro("admin", "VERTICE_ADMIN_PORT definida sem VERTICE_ADMIN_SENHA: painel desligado");
    return null;
  }
  const admin = criarAdmin({
    registro,
    instaladores,
    senha: process.env.VERTICE_ADMIN_SENHA,
    hostsPermitidos: String(process.env.VERTICE_ADMIN_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean),
  });
  try {
    await admin.abrir({ porta: Number(porta), host: process.env.VERTICE_ADMIN_HOST || "127.0.0.1" });
    return admin;
  } catch (erro) {
    registro.erro("admin", `painel não abriu: ${erro.message}`);
    return null;
  }
}

export async function startVerticeServer({
  port = defaultPort,
  host,
  fallbackToFreePort = false,
  chat: opcoesDoChat,
} = {}) {
  await iniciarRegistro(opcoesDoChat?.dados);
  await iniciarChat(opcoesDoChat);
  await iniciarEfeitos(opcoesDoChat);
  const { server, websocket, protocol, batimento } = createVerticeServer();
  const admin = await abrirAdmin();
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
            clearInterval(batimento);
            admin?.fechar();
            for (const client of websocket.clients) client.terminate();
            websocket.close(() =>
              server.close(async () => {
                await chat?.encerrar();
                chat = null;
                await efeitos?.encerrar();
                efeitos = null;
                clearInterval(podaDosLogs);
                await registro.esvaziar();
                await persistenciaDoPainel?.encerrar();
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

// Um erro inesperado não pode derrubar a sala inteira: registra e segue.
function protegerProcesso() {
  process.on("uncaughtException", (error) =>
    console.error("Erro não tratado:", error),
  );
  process.on("unhandledRejection", (error) =>
    console.error("Promessa rejeitada:", error),
  );
  // `docker stop` manda SIGTERM: grava o que ainda está na fila do registro.
  for (const sinal of ["SIGTERM", "SIGINT"])
    process.on(sinal, () => {
      registro.esvaziar().finally(() => process.exit(0));
    });
}

if (executedDirectly) {
  protegerProcesso();
  startVerticeServer({ fallbackToFreePort: false })
    .then(({ url }) => console.log(`Vértice em ${url}`))
    .catch((error) => {
      console.error(`Não foi possível iniciar o servidor: ${error.message}`);
      process.exitCode = 1;
    });
}
