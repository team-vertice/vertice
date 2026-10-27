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
import { criarContas } from "./contas/index.js";
import { autorizarMensagem, politicaHttp } from "./contas/politicas.js";
import {
  CHAVES_DE_SALA,
  PERMISSOES_DE_SALA,
  alvoValido,
  lerValor,
  limparPermissoesDeSala,
  podeNaSala,
} from "./contas/permissoes-de-sala.js";
import { configuracaoDeContas } from "./config/contas.js";
import { idiomaDaInstancia } from "./config/idioma.js";
import {
  diasAte,
  limparExibicao,
  proximaTrocaDeUsuario,
} from "./contas/identidade.js";
import { criarAdmin } from "./admin/admin.js";
import { criarInstaladores } from "./admin/instaladores.js";
import { abrirPersistencia } from "./admin/persistencia.js";
import { criarRegistro } from "./admin/registro.js";
import { criarArmazenamentoEmDisco } from "./chat/armazenamento.js";
import { criarArmazenamentoS3 } from "./chat/armazenamento-s3.js";
import { criarBuscadorDePrevia } from "./chat/previa.js";
import { canalDoBot, podeEntrarNaVoz } from "./bots/contrato.js";
import { criarBots } from "./bots/index.js";
import { resolverSegredo } from "./contas/index.js";
import { criarPersistenciaDeSalas } from "./salas/persistencia.js";
import { lerLayoutSalvo, limparLayout } from "./salas/grupos.js";
import { grupoDaSala, permissoesEfetivas } from "./salas/heranca.js";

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
// Contas persistentes e cargos: só existem no modo servidor (DATABASE_URL ou
// VERTICE_AUTH=servidor). No modo local o módulo nem é instanciado.
let contas = null;
// Salas no banco (SQLite ou Postgres). Sem banco, ficam só em memória.
let salasDb = null;
// Grupos da barra lateral: do servidor, iguais para todo mundo. `null` = o
// cliente monta o padrão (voz/texto) a partir das salas que enxerga.
let gruposDasSalas = null;
// Prazo entre trocas de nome de usuário. No modo servidor quem aplica é o
// módulo de contas; no modo local a mesma régua vale para as contas em memória,
// então o número fica aqui também (`VERTICE_TROCAR_USUARIO_DIAS`).
let trocaDeUsuarioDias = 30;
/**
 * Exceções que valem para a sala: as do grupo, quando ela herda, com as da
 * própria sala por cima (a sala sempre ganha). Tudo que decide acesso — lista,
 * entrada, chat, quem vê a sala — passa por aqui.
 */
function permissoesDaSala(room) {
  if (!room) return {};
  if (!room.herdaGrupo) return room.permissoes ?? {};
  return permissoesEfetivas(room, gruposDasSalas);
}

/** Socket de bot: o que ele alcança vem do token, não das exceções da sala. */
const ehBot = (socket) => Boolean(socket?.conta?.bot);

/**
 * Clique em botão de bot tem teto por socket: o clique vira evento no programa
 * do bot, e sem isso um cliente vira flood. O balde vive no próprio socket —
 * some junto com ele, sem mapa para limpar.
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
 * Botões que o bot pôs no card dele agora (ele anuncia pelo gateway). Fica
 * `undefined` quando não há botões, para o payload de quem não é bot não crescer.
 */
function botoesDe(socket) {
  if (!ehBot(socket)) return undefined;
  const lista = bots?.botoesDe?.(socket.conta?.id) ?? [];
  return lista.length ? lista : undefined;
}

/**
 * Regras por sala (acessar/conversar). No modo local não há contas nem cargos:
 * vale o comportamento de sempre. Sem nome no socket o aperto de mão ainda não
 * aconteceu — a lista sai completa e é refiltrada depois do login.
 */
function podeNaSalaDe(socket, chave, codigo = socket?.roomCode) {
  if (!contas || !socket?.name || !socket.conta) return true;
  if (!codigo) return false;
  const room = rooms.get(codigo);
  // Quem criou a sala não se tranca fora dela por engano ao fechar @all.
  if (chave === "acessar" && room?.owner && socket.conta.id === room.owner)
    return true;
  return podeNaSala(socket.conta, permissoesDaSala(room), chave);
}

/** Dono, Administrador, `gerenciar_salas` ou quem criou a sala. */
function podeGerenciarSala(socket, room) {
  if (!contas || !room || !socket?.name) return false;
  const perfil = socket.conta;
  if (!perfil) return false;
  if (perfil.dono) return true;
  if ((perfil.permissoes ?? []).includes("gerenciar_salas")) return true;
  return Boolean(room.owner && room.owner === perfil.id);
}

/**
 * Mesma regra de `podeNaSalaDe("acessar")`, mas para o perfil de outra pessoa:
 * a lista de quem enxerga o canal pergunta por todas as contas, não só pelo
 * socket da vez.
 */
function podeVerSala(perfil, room) {
  if (!contas || !room || !perfil) return true;
  if (room.owner && perfil.id === room.owner) return true;
  return podeNaSala(perfil, permissoesDaSala(room), "acessar");
}

const portaDasSalas = {
  salaDe: (socket) => socket.roomCode ?? null,
  membros: (codigo) =>
    [...(rooms.get(codigo)?.members.values() ?? [])].map((membro) => membro.socket),
  enviar: (socket, mensagem) => send(socket, mensagem),
  socketPorToken: (token) =>
    contas
      ? contas.socketPorAcesso(token)
      : [...sockets.values()].find((socket) => socket.token === token) ?? null,
  salasExistentes: () => [...rooms.keys()],
  salaProtegida: (codigo) => Boolean(rooms.get(codigo)?.senha),
  // O chat e os efeitos perguntam por aqui: as exceções da sala ficam no
  // servidor, e nenhum módulo precisa conhecer cargos.
  podeAcessar: (socket, codigo) => podeNaSalaDe(socket, "acessar", codigo),
  podeConversar: (socket, codigo) => podeNaSalaDe(socket, "conversar", codigo),
};

// Voz vista pelos bots (server/bots/gateway.js). O bot entra na sala como
// qualquer participante: a malha continua sendo entre os pares, e o servidor
// só repassa a sinalização — nunca toca no áudio.
const portaDaVoz = {
  /** Devolve `{ nome, peers }` ou `{ erro }`. */
  async entrar(socket, codigo) {
    const room = rooms.get(String(codigo ?? "").toUpperCase());
    if (!room) return { erro: "Sala não encontrada." };
    if (room.tipo === "texto") return { erro: "Esta sala é só de texto." };
    // Sem checagem de senha: o bot não digita senha, e o que libera a entrada
    // dele é o token (a lista de canais do painel), como para o Dono.
    if (!podeNaSalaDe(socket, "acessar", room.code))
      return { erro: "O bot não tem acesso a esta sala." };
    // O bot publica áudio sempre: não há "mudo" do lado dele.
    socket.presence = { muted: false, screenSharing: false, deafened: false };
    joinRoom(socket, room.code);
    return {
      nome: room.name,
      peers: [...room.members.values()]
        .filter((membro) => membro.socket !== socket)
        .map((membro) => ({
          id: membro.id,
          nome: membro.name,
          bot: Boolean(membro.socket?.bot),
        })),
    };
  },

  sair(socket) {
    if (socket.roomCode) leaveRoom(socket);
  },

  /**
   * O bot anuncia que está transmitindo vídeo (ou parou). É o mesmo caminho da
   * mensagem `presence` das pessoas: guarda no socket, avisa a sala
   * (`peer-updated`) e a barra lateral (`rooms`). Sem esse anúncio o cliente
   * recebe a track e **não** monta o painel — a regra está em
   * `client/src/lib/webrtc/palco.ts` (a presença manda, a track só diz se há
   * imagem).
   */
  /**
   * Reavisa a sala com os valores atuais (o bot trocou os botões do card).
   * `updateMember` é o mesmo caminho do `presence`: manda `peer-updated`.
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
   * Em que sala de **voz** esta pessoa está agora (null = fora). É o que deixa o
   * bot responder "vou tocar na sala em que você está" sem perguntar nada.
   *
   * Procura pela conta (a mesma que assina a mensagem) e, para visitante, pelo
   * nome. Conta em duas salas ao mesmo tempo (duas abas) devolve a primeira —
   * quem chama não tem como escolher por ela.
   */
  ondeEsta({ contaId = null, nome = null } = {}) {
    if (!contaId && !nome) return null;
    for (const room of rooms.values()) {
      if (room.tipo === "texto") continue;
      for (const membro of room.members.values()) {
        const mesmaConta = contaId && membro.contaId === contaId;
        const mesmoNome = !contaId && !membro.contaId && membro.name === nome;
        if (mesmaConta || mesmoNome) return { code: room.code, nome: room.name };
      }
    }
    return null;
  },

  /** Oferta/resposta/candidato direto ao par, se ele estiver na mesma sala. */
  enviarPara(socket, para, signal) {
    const room = rooms.get(socket.roomCode ?? "");
    const alvo = room?.members.get(String(para));
    if (!alvo) return false;
    send(alvo.socket, { type: "signal", from: socket.id, signal });
    return true;
  },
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
      // No modo local o comportamento antigo (qualquer um apaga) continua.
      podeRemover: (socket) =>
        contas ? contas.pode(socket, "gerenciar_efeitos") : true,
      // Adicionar efeito é permissão de cargo: no modo local, todos podem.
      podeAdicionar: (socket) =>
        contas ? contas.pode(socket, "adicionar_efeitos") : true,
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

async function iniciarContas({ dados, config } = {}) {
  const resolvida = config ?? configuracaoDeContas(process.env);
  // Vale nos dois modos: no local a régua é aplicada aqui mesmo.
  trocaDeUsuarioDias = resolvida.trocaDeUsuarioDias;
  if (contas) return;
  if (resolvida.modo !== "servidor") return;
  // Falha aqui derruba a partida: subir sem autenticação em modo publicado
  // seria pior do que não subir.
  contas = await criarContas({
    conexoes: {
      enviar: (socket, mensagem) => send(socket, mensagem),
      todos: () => [...sockets.values()].filter((socket) => socket.name),
      aoDeslogar: (socket) => leaveRoom(socket),
      // O nome de exibição mudou: a sala, a vaga de retomada e a lista de quem
      // enxerga o canal guardam o nome antigo. Quem sabe corrigir tudo isso é
      // este arquivo, não o módulo de contas.
      aoTrocarNome: (socket) => {
        for (const sessao of sessoes.values())
          if (sessao.id === socket.id) sessao.name = socket.name;
        const sala = rooms.get(socket.roomCode);
        const membro = sala?.members.get(socket.id);
        if (membro) {
          membro.name = socket.name;
          // `peer-updated` com os valores atuais avisa a chamada inteira.
          updateMember(socket, {});
        }
        void anunciarPessoas();
      },
      // Depois de mudar cargo, a lista de salas é reenviada para as etiquetas
      // refletirem a hierarquia nova sem esperar a próxima presença.
      anunciarSalas: () => announceRooms(),
      // No login, só este socket precisa da lista: agora ela é filtrada pelas
      // permissões de sala do perfil que acabou de entrar.
      anunciarSalasPara: (socket) => {
        send(socket, { type: "rooms", rooms: roomList(socket) });
        // Os grupos da barra lateral vão junto: cada um recebe o layout do
        // servidor e o seu direito (ou não) de editar.
        enviarGrupos(socket);
        // A conta acabou de ficar online: quem está com a lista de pessoas
        // aberta precisa ver o ponto verde sem esperar a próxima entrada.
        void anunciarPessoas();
      },
    },
    dados: pastaDeDados(dados),
    databaseUrl: process.env.DATABASE_URL || undefined,
    segredo: resolvida.segredo,
    googleClientId: resolvida.googleClientId,
    convidados: resolvida.convidados,
    senhaMinima: resolvida.senhaMinima,
    minutosDeAcesso: resolvida.minutosDeAcesso,
    diasDeRefresh: resolvida.diasDeRefresh,
    horasDeConvidado: resolvida.horasDeConvidado,
    trocaDeUsuarioDias: resolvida.trocaDeUsuarioDias,
    donoInicial: resolvida.donoInicial,
    registro,
  });
  registro.info(
    "contas",
    `modo servidor${process.env.DATABASE_URL ? " (DATABASE_URL)" : ""}: contas persistentes e cargos ativos`,
  );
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
      // No modo local ninguém tem cargo, e o comportamento antigo (qualquer um
      // fixa, só o autor apaga) continua. No modo servidor, só quem tem a
      // permissão.
      podeModerar: (socket) =>
        contas ? contas.pode(socket, "moderar_chat") : false,
      podeFixar: (socket) =>
        contas ? contas.pode(socket, "moderar_chat") : true,
      // Exceções da sala: a mesma resposta que a entrada usa, para chat e
      // chamada nunca discordarem sobre quem pode o quê.
      podeAcessar: (socket, codigo) => portaDasSalas.podeAcessar(socket, codigo),
      podeConversar: (socket, codigo) => portaDasSalas.podeConversar(socket, codigo),
      // Menção: o chat entrega o texto e quem resolve conta/presença é daqui.
      mencionar: (dados) => avisarMencoes(dados),
    });
  } catch (erro) {
    console.error("Chat indisponível; a voz segue sem ele:", erro.message);
  }
}

// Bots (server/bots/): tokens gerados no painel, sessão curta e, adiante, o
// gateway. Sem o módulo, o resto do servidor segue igual — só as rotas
// `/api/bots` respondem 503.
let bots = null;

async function iniciarBots({ dados } = {}) {
  if (bots) return;
  const pasta = pastaDeDados(dados);
  try {
    // Mesmo segredo das sessões de gente: em SQLite é gerado em dados/, com
    // Postgres é o VERTICE_JWT_SEGREDO obrigatório.
    const segredo = await resolverSegredo({
      segredo: process.env.VERTICE_JWT_SEGREDO || null,
      dados: pasta,
      databaseUrl: process.env.DATABASE_URL || undefined,
    });
    bots = await criarBots({
      dados: pasta,
      databaseUrl: process.env.DATABASE_URL || undefined,
      segredo,
      contas,
      chat,
      resolverSala: (code) => {
        const room = rooms.get(code);
        return room
          ? { code: room.code, name: room.name, tipo: room.tipo }
          : null;
      },
      // A voz do bot é mais um par da malha: ele entra na sala como qualquer
      // participante e a sinalização passa pelo servidor.
      voz: portaDaVoz,
      // O acesso à sala é conferido a cada evento, não só na inscrição: fechar
      // a sala (ou tirar a exceção) vale na hora.
      podeAcessar: (socket, codigo) => portaDasSalas.podeAcessar(socket, codigo),
      // Para o curinga `*`: o módulo precisa saber quais canais existem (e ser
      // avisado quando um novo nasce).
      salas: () =>
        [...rooms.values()].map((sala) => ({
          code: sala.code,
          name: sala.name,
          tipo: sala.tipo ?? "voz",
        })),
      iceServers: () => getIceServers(),
      registro,
    });
    registro.info("bot", "módulo de bots pronto");
  } catch (erro) {
    console.error("Bots indisponíveis; o resto segue sem eles:", erro.message);
  }
}

/**
 * Sala temporária vazia some — e o chat dela junto. As demais ficam na lista
 * mesmo vazias, porque agora são persistentes.
 */
function removerSeVazia(room) {
  if (!room || room.members.size > 0) return false;
  if (room.permanente || !room.temporaria) return false;
  return removerSala(room);
}

/** Tira a sala da memória, do banco e o chat dela. */
function removerSala(room) {
  if (!rooms.delete(room.code)) return false;
  if (salasDb)
    void salasDb
      .apagar(room.code)
      .catch((erro) => console.error(`[salas] não consegui apagar ${room.code}:`, erro.message));
  chat?.aoSalaRemovida(room.code);
  return true;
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

const MAX_NOME_DE_SALA = 40;

/** Nome com acentos e espaços, sem controles: é o que a pessoa lê. */
function limparNomeDeSala(bruto) {
  return String(bruto ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, MAX_NOME_DE_SALA);
}

/** Código a partir de um texto: sem acento, só letras/números, até 8. */
function codigoDeSala(bruto) {
  return String(bruto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 8);
}

/**
 * As três salas de sempre existem em toda partida. Com banco, entram nele na
 * primeira vez; sem banco, ficam só em memória.
 */
function semearSalasPadrao({ persistir = true } = {}) {
  for (const padrao of defaultRooms) {
    if (rooms.has(padrao.code)) continue;
    const sala = {
      ...padrao,
      owner: null,
      senha: null,
      permissoes: {},
      tipo: "voz",
      permanente: true,
      temporaria: false,
      criadaEm: Date.now(),
    };
    rooms.set(sala.code, { ...sala, members: new Map() });
    if (persistir)
      void salasDb?.salvar(sala).catch((erro) =>
        console.error(`[salas] não consegui guardar ${sala.code}:`, erro.message),
      );
  }
}

/**
 * Carrega as salas do banco. Precisa rodar antes do chat: a faxina de órfãos do
 * chat compara as mensagens com `salasExistentes()` e apagaria o histórico de
 * uma sala que ainda não voltou para a memória.
 */
async function iniciarSalas({ dados } = {}) {
  if (salasDb) return;
  // Modo local (desktop) segue em memória, como sempre: não há contas para
  // administrar salas depois, e persistir só criaria sala impossível de apagar.
  if (!contas) {
    semearSalasPadrao({ persistir: false });
    return;
  }
  try {
    salasDb = await criarPersistenciaDeSalas({
      databaseUrl: process.env.DATABASE_URL || undefined,
      dados: pastaDeDados(dados),
    });
    for (const sala of await salasDb.listar()) {
      // Temporária só existe enquanto tem gente. Se sobrou no banco (queda do
      // servidor com alguém dentro), na partida já está vazia: descarta — o
      // chat dela é limpo pelo `limparOrfas` do chat, que roda em seguida.
      if (sala.temporaria) {
        void salasDb
          .apagar(sala.code)
          .catch((erro) =>
            console.error(`[salas] não consegui descartar a temporária ${sala.code}:`, erro.message),
          );
        continue;
      }
      rooms.set(sala.code, {
        ...sala,
        // Defensivo: o banco pode ter sido editado à mão.
        permissoes: limparPermissoesDeSala(sala.permissoes),
        members: new Map(),
      });
    }
    semearSalasPadrao();
    registro.info("salas", `${rooms.size} sala(s) carregada(s) do banco`);
    try {
      gruposDasSalas = lerLayoutSalvo(await salasDb.lerGrupos());
    } catch (erro) {
      console.error("[salas] não consegui ler os grupos:", erro.message);
    }
  } catch (erro) {
    console.error("Salas sem banco; seguindo só em memória:", erro.message);
    salasDb = null;
    semearSalasPadrao({ persistir: false });
  }
}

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

function roomList(socket = null) {
  // Só aparece a sala que a pessoa pode acessar: convidado vê o que @all deixa,
  // e quem tem cargo vê também as salas liberadas para ele.
  return [...rooms.values()]
    .filter((room) => podeNaSalaDe(socket, "acessar", room.code))
    .map((room) => {
      const { code, name, description, icon, members, senha, tipo } = room;
      return {
        code,
        name,
        description,
        icon,
        tipo: tipo === "texto" ? "texto" : "voz",
        count: members.size,
        // Só o fato de ter senha é público; a senha em si nunca sai do servidor.
        protegida: Boolean(senha),
        // O compositor do chat e o botão de permissões são desenhados com isto.
        podeConversar: podeNaSalaDe(socket, "conversar", code),
        gerenciar: podeGerenciarSala(socket, room),
        // Quem está na sala, para a barra lateral — menos nas salas com senha:
        // ali só a quantidade é pública, como sempre foi.
        participantes: senha
          ? []
          : [...members.values()].map(({ id, name, account, muted, screenSharing, deafened, contaId }) => ({
              id,
              name,
              account: Boolean(account),
              muted: Boolean(muted),
              screenSharing: Boolean(screenSharing),
              deafened: Boolean(deafened),
              cargo: contas?.cargoPrincipalDe(contaId) ?? null,
            })),
      };
    });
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
  // Cada socket recebe a lista que ele pode ver — inclusive o `podeConversar`,
  // que muda na hora quando alguém mexe nas permissões da sala.
  for (const client of sockets.values())
    send(client, { type: "rooms", rooms: roomList(client) });
  // Quem entrou, saiu ou mudou de permissão também muda a lista de quem enxerga
  // o canal. Sem painel aberto, isto não consulta nada.
  void anunciarPessoas();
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
    .map(({ id, name, account, muted, screenSharing, deafened, contaId, socket }) => ({
      id,
      name,
      account,
      muted,
      screenSharing,
      deafened,
      cargo: contas?.cargoPrincipalDe(contaId) ?? null,
      bot: Boolean(socket?.bot),
      botoes: botoesDe(socket),
    }));
}

function createRoom(socket, mensagem = {}) {
  const nome = limparNomeDeSala(mensagem.name) || "Nova sala";
  const codigoDigitado = codigoDeSala(mensagem.code);
  const informouCodigo = Boolean(codigoDigitado);

  let code = codigoDigitado || codigoDeSala(nome);
  if (!code) code = randomBytes(3).toString("hex").toUpperCase();

  if (rooms.has(code)) {
    if (informouCodigo)
      return send(socket, {
        type: "error",
        message: "Esse código de sala já está em uso.",
      });
    // O nome gerou um código ocupado: sorteia um livre em vez de recusar.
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
  // Sala de texto é canal: ninguém "entra" nela, então não existe temporária.
  // Fica até ser apagada — por isso convidado (que não pode apagar) não cria.
  if (tipo === "texto" && contas && !socket.conta?.id)
    return send(socket, {
      type: "error",
      message: "Entre com uma conta para criar uma sala de texto.",
    });
  // Convidado (sem conta) e modo local não têm como administrar a sala de voz
  // depois: ela nasce temporária para não virar sala que ninguém consegue apagar.
  const temporaria =
    tipo === "texto" ? false : Boolean(mensagem.temporary) || !contas || !socket.conta?.id;
  const sala = {
    code,
    name: nome,
    description:
      (tipo === "texto"
        ? "sala de texto"
        : limpa
          ? "sala com senha"
          : "sala privada por convite") + (temporaria ? " · temporária" : ""),
    icon: tipo === "texto" ? "✎" : limpa ? "🔒" : "✦",
    tipo,
    // No modo servidor o dono da sala é a conta; no local, o usuário em memória.
    owner: socket.conta?.id ?? socket.user?.id ?? null,
    senha: limpa ? protegerSenha(limpa) : null,
    // Sala nasce aberta: exceções de @all, cargos e contas entram depois.
    permissoes: {},
    permanente: false,
    temporaria,
    criadaEm: Date.now(),
  };

  rooms.set(code, { ...sala, members: new Map() });
  if (salasDb)
    void salasDb
      .salvar(sala)
      .catch((erro) => console.error(`[salas] não consegui guardar ${code}:`, erro.message));

  registro.info(
    "sala",
    `${socket.name} criou ${code} (“${nome}”)${limpa ? " com senha" : ""}${temporaria ? ", temporária" : ""}`,
    { sala: code },
  );
  send(socket, {
    type: "room-created",
    code,
    name: nome,
    tipo,
    protegida: Boolean(limpa),
    temporaria,
  });
  // Quem cria já fica com a sala à mão: na de voz, entra nela; na de texto,
  // abre o canal (sem senha: quem criou já provou que sabe).
  if (tipo === "texto") {
    // Bot com "todos os canais de texto" passa a ouvir a sala nova.
    bots?.aoSalaCriada?.(code, "texto");
    // Não há `joinRoom` para avisar todo mundo: a lista sai daqui.
    announceRooms();
    return abrirSalaDeTexto(socket, { code }, { senhaConferida: true });
  }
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
  // Sala de texto não é uma chamada: abre-se para ler e escrever, sem virar
  // membro — e sem tirar a pessoa da sala de voz em que ela já está.
  if (room.tipo === "texto")
    return send(socket, {
      type: "error",
      message: "Esta sala é só de texto: abra para ler e escrever.",
    });
  // Bot não digita senha: a liberação é o token, então ele entra direto (o
  // Dono ainda precisa digitar; o bot não tem como).
  if (room.senha && !ehBot(socket) && !senhaConfere(room.senha, senha)) {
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
  // Exceção de @all/cargo/conta pode fechar a sala — inclusive para convidado,
  // que só é alcançado pela linha de @all.
  if (!podeNaSalaDe(socket, "acessar", room.code)) {
    registro.aviso("sala", `acesso negado à sala ${room.code}: ${socket.name}`, {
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
  // Entrou numa sala: o chat que ele lia de fora deixa de ser o alvo de
  // escrita. O chat da sala nova é pedido pelo cliente logo depois.
  chat?.aoEntrar(socket);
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
      podeConversar: podeNaSalaDe(socket, "conversar", room.code),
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
        cargo: contas?.cargoPrincipalDe(socket.conta?.id) ?? null,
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
        cargo: contas?.cargoPrincipalDe(member.socket?.conta?.id) ?? null,
        bot: Boolean(member.socket?.bot),
        botoes: botoesDe(member.socket),
      },
    },
    socket.id,
  );
}

// ---- quem enxerga o canal --------------------------------------------------

/**
 * Todas as pessoas que podem ver este canal e se estão online agora.
 *
 * No modo servidor são as contas (mesmas exceções de `acessar`, com o Dono e a
 * sala criada por alguém passando por cima) mais os visitantes conectados, que
 * só aparecem onde @all deixa. No modo local não há cargos: valem as contas em
 * memória e os visitantes. `online` é ter um socket aberto neste momento.
 */
async function pessoasDaSala(room) {
  const pessoas = [];
  const online = new Set();
  for (const cliente of sockets.values()) {
    if (cliente.conta?.id) online.add(cliente.conta.id);
    if (cliente.user?.id) online.add(cliente.user.id);
  }
  const anotar = (pessoa) => {
    const repetida = pessoas.some(
      (p) => p.usuario === pessoa.usuario && Boolean(p.visitante) === Boolean(pessoa.visitante),
    );
    if (!repetida) pessoas.push(pessoa);
  };

  // Bots que enxergam este canal (painel: `canaisTexto`/`canaisVoz`), online
  // quando o gateway deles está conectado. Não passam por cargo nem por conta.
  for (const bot of (await bots?.botsAtivos()) ?? []) {
    const enxerga =
      Boolean(canalDoBot(bot, room.code)) || podeEntrarNaVoz(bot, room.code);
    if (!enxerga) continue;
    anotar({
      contaId: bot.id,
      usuario: bot.usuario,
      exibicao: bot.exibicao,
      bot: true,
      online: Boolean(bots?.gateway?.estaConectado(bot.id)),
    });
  }

  if (contas) {
    for (const { contaId, usuario, exibicao, dono, cargo, perfil } of await contas.perfisDasContas()) {
      if (!podeVerSala(perfil, room)) continue;
      anotar({ contaId, usuario, exibicao, dono, cargo, online: online.has(contaId) });
    }
    for (const cliente of sockets.values()) {
      if (!cliente.name || cliente.conta?.id || cliente.user?.id) continue;
      if (!podeNaSalaDe(cliente, "acessar", room.code)) continue;
      anotar({ usuario: cliente.name, visitante: true, online: true });
    }
  } else {
    for (const user of users.values())
      anotar({
        contaId: user.id,
        usuario: user.username,
        // No modo local o nick vive no cadastro em memória; o login continua
        // sendo `username`.
        exibicao: user.exibicao ?? user.username,
        online: online.has(user.id),
      });
    for (const cliente of sockets.values()) {
      if (!cliente.name || cliente.user?.id) continue;
      anotar({ usuario: cliente.name, visitante: true, online: true });
    }
  }

  // Quem está online primeiro: a lista serve para ver com quem dá para falar.
  // A ordem é pelo nome que aparece, que é o que a tela mostra.
  const nomeVisivel = (pessoa) => pessoa.exibicao ?? pessoa.usuario;
  return pessoas.sort(
    (a, b) =>
      Number(b.online) - Number(a.online) ||
      nomeVisivel(a).localeCompare(nomeVisivel(b), "pt-BR"),
  );
}

/**
 * Responde quem enxerga a sala. Só quem enxerga pode perguntar — e o pedido
 * também assina as próximas mudanças (entrou, saiu, ficou offline), que chegam
 * pelo mesmo `sala:pessoas` sem o cliente precisar perguntar de novo.
 */
async function enviarPessoas(socket, mensagem) {
  const code = text(mensagem.code, 8).toUpperCase();
  const room = rooms.get(code);
  if (!room || !podeNaSalaDe(socket, "acessar", room.code))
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
    console.error("[sala] pessoas:", erro);
    send(socket, {
      type: "sala:pessoas",
      code: room.code,
      pessoas: [],
      erro: "Não consegui listar quem vê esta sala.",
    });
  }
}

/**
 * Reenvia a lista para quem está com ela aberta. Sem ninguém olhando, não
 * consulta nada: presença e entradas em sala não custam banco à toa.
 */
async function anunciarPessoas(codigo = null) {
  const porSala = new Map();
  for (const cliente of sockets.values()) {
    for (const code of cliente.pessoasDe ?? []) {
      if (codigo && code !== codigo) continue;
      const lista = porSala.get(code) ?? [];
      lista.push(cliente);
      porSala.set(code, lista);
    }
  }
  for (const [code, clientes] of porSala) {
    const room = rooms.get(code);
    let pessoas = [];
    if (room) {
      try {
        pessoas = await pessoasDaSala(room);
      } catch (erro) {
        console.error("[sala] pessoas:", erro);
      }
    }
    for (const cliente of clientes) send(cliente, { type: "sala:pessoas", code, pessoas });
  }
}

// ---- identidade das contas em memória --------------------------------------

/**
 * No modo local não há JWT nem cargos: a conta é um objeto em `users`. Ainda
 * assim ela responde no mesmo formato do perfil do modo servidor — a aba Conta
 * é uma só, e o nick precisa significar a mesma coisa nos dois modos.
 */
const nomeVisivelDaContaLocal = (user) => user?.exibicao || user?.username || "";

function trocaDaContaLocal(user) {
  const proximaEm = proximaTrocaDeUsuario(
    { usuario_trocado_em: user?.usuarioTrocadoEm, criada_em: user?.criadaEm },
    { dias: trocaDeUsuarioDias, agora: Date.now() },
  );
  return {
    dias: trocaDeUsuarioDias,
    proximaEm,
    faltamDias: diasAte(proximaEm, Date.now()),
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
 * O nick mudou: todo socket desta conta passa a assinar com o nome novo. Sala,
 * vaga de retomada e lista de quem enxerga guardam nomes, então são corrigidos
 * aqui — o mesmo trabalho que `aoTrocarNome` faz no modo servidor.
 */
function aplicarNomeLocal(user) {
  const nome = nomeVisivelDaContaLocal(user);
  for (const cliente of sockets.values()) {
    if (cliente.user !== user) continue;
    const anterior = cliente.name;
    cliente.name = nome;
    for (const sessao of sessoes.values())
      if (sessao.id === cliente.id) sessao.name = nome;
    if (anterior !== nome) {
      const sala = rooms.get(cliente.roomCode);
      const membro = sala?.members.get(cliente.id);
      if (membro) {
        membro.name = nome;
        updateMember(cliente, {});
      }
    }
    send(cliente, { type: "conta:perfil", perfil: perfilLocal(user) });
  }
  announceRooms();
  void anunciarPessoas();
}

/** Erro da aba Conta no modo local, no mesmo formato do modo servidor. */
const erroDeIdentidade = (socket, origem, message, codigo = "validacao") =>
  send(socket, { type: "conta:erro", message, codigo, origem });

// ---- menções ---------------------------------------------------------------

/** Mesma regra do cliente: `@nome` como palavra inteira, sem diferenciar caixa. */
function mencionaNoTexto(texto, nome) {
  if (!texto || !nome) return false;
  const alvo = String(nome).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w@])@${alvo}(?![\\w.-])`, "i").test(texto);
}

/**
 * Avisa quem foi mencionado — **onde a pessoa estiver**. O aviso de mensagem
 * normal só vale para a sala em que se está (ou para o chat aberto); a menção
 * atravessa isso: outra chamada, nenhuma sala, só o app aberto. O que ela
 * precisa é estar conectada e **enxergar** o canal onde a mensagem foi escrita
 * — avisar quem não pode ler a sala seria avisar de algo que a pessoa não abre.
 *
 * O casamento é pelo `@login` (o que o autocompletar insere) e também pelo nome
 * de exibição, para quem escreve o nome à mão.
 */
async function avisarMencoes({ id, sala: codigo, texto, autor, autorConta }) {
  const room = rooms.get(codigo);
  if (!room) return;
  for (const cliente of sockets.values()) {
    // Modo servidor tem perfil; no local a conta é o registro em memória.
    const conta = cliente.conta ?? null;
    const local = contas ? null : cliente.user ?? null;
    const contaId = conta?.id ?? local?.id ?? null;
    if (!contaId || contaId === autorConta) continue;
    const usuario = conta?.usuario ?? local?.username ?? null;
    const exibicao = conta?.exibicao ?? local?.exibicao ?? usuario;
    if (!mencionaNoTexto(texto, usuario) && !mencionaNoTexto(texto, exibicao))
      continue;
    if (contas && !podeVerSala(conta, room)) continue;
    send(cliente, {
      type: "chat:mencao",
      id,
      de: autor,
      sala: { code: room.code, name: room.name },
      texto,
    });
    registro.info("chat", `menção avisada: ${cliente.name}`, {
      sala: room.code,
      para: cliente.name,
    });
  }
}

// ---- grupos da barra lateral -----------------------------------------------

/**
 * Quem organiza os grupos: Dono e Administrador. No modo local não há cargos —
 * vale a conta criada no app (registrar/entrar), não o visitante. Convidado
 * nunca mexe no layout do servidor.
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
  // As exceções de cada grupo só interessam a quem organiza — o resto do
  // servidor não precisa saber quem foi barrado de onde.
  const layout =
    gruposDasSalas && !podeEditar
      ? {
          grupos: gruposDasSalas.grupos.map(({ permissoes, ...resto }) => resto),
          soltas: gruposDasSalas.soltas,
        }
      : gruposDasSalas;
  send(socket, { type: "sala:grupos", layout, podeEditar });
}

/** Layout novo para todo mundo — cada um com o seu `podeEditar`. */
function anunciarGrupos() {
  for (const cliente of sockets.values()) enviarGrupos(cliente);
}

/**
 * Grava o layout (só Dono/Administrador). O cliente manda o layout inteiro,
 * porque é ele que tem a lista na mão; o servidor limpa, guarda e distribui.
 */
function definirGrupos(socket, mensagem) {
  if (!podeEditarGrupos(socket))
    return send(socket, {
      type: "sala:erro",
      message: "Só o Dono ou um Administrador organiza os grupos de salas.",
    });
  // As permissões de cada grupo vêm junto; se algum cliente antigo não mandar,
  // as que já estavam guardadas continuam valendo.
  gruposDasSalas = limparLayout(mensagem.layout, gruposDasSalas?.grupos);
  salvarLayoutNoBanco();
  registro.info("sala", `${socket.name} organizou os grupos de salas`);
  anunciarGrupos();
}

function salvarLayoutNoBanco() {
  if (!salasDb) return;
  void salasDb
    .salvarGrupos(JSON.stringify(gruposDasSalas))
    .catch((erro) =>
      console.error("[salas] não consegui guardar os grupos:", erro.message),
    );
}

// ---- permissões de grupo ---------------------------------------------------

function acharGrupo(grupoId) {
  const id = text(grupoId, 32);
  if (!id) return null;
  return gruposDasSalas?.grupos.find((grupo) => grupo.id === id) ?? null;
}

/** Grupo com (ou sem) exceções — sem nenhuma, a chave nem aparece. */
function comPermissoes(grupo, permissoes) {
  const { permissoes: anteriores, ...resto } = grupo;
  return Object.keys(permissoes).length > 0 ? { ...resto, permissoes } : resto;
}

/**
 * As exceções do grupo e quem pode ser alvo (cargos e contas). Grupo é coisa de
 * Dono/Administrador: a leitura usa a mesma checagem da escrita.
 */
async function enviarPermissoesDoGrupo(socket, mensagem) {
  if (!podeEditarGrupos(socket))
    return send(socket, {
      type: "sala:erro",
      message: "Só o Dono ou um Administrador mexe nas permissões dos grupos.",
    });
  const grupo = acharGrupo(mensagem?.grupoId);
  if (!grupo)
    return send(socket, { type: "sala:erro", message: "Grupo não encontrado." });
  try {
    const [cargos, membros] = await Promise.all([
      contas?.cargosPublicos?.() ?? [],
      contas?.membrosPublicos?.() ?? [],
    ]);
    send(socket, {
      type: "sala:grupo:permissoes",
      grupoId: grupo.id,
      nome: grupo.nome,
      permissoes: grupo.permissoes ?? {},
      catalogo: PERMISSOES_DE_SALA,
      cargos,
      membros,
    });
  } catch (erro) {
    console.error("[sala] permissões do grupo:", erro);
    send(socket, {
      type: "sala:erro",
      message: "Não consegui ler as permissões deste grupo.",
    });
  }
}

/**
 * Define (permitir/negar) ou remove (null = herdar) uma exceção do grupo. As
 * salas que herdam mudam de acesso na hora: a lista é recalculada e quem
 * perdeu o acesso sai.
 */
function definirPermissaoDoGrupo(socket, mensagem) {
  if (!podeEditarGrupos(socket))
    return send(socket, {
      type: "sala:erro",
      message: "Só o Dono ou um Administrador mexe nas permissões dos grupos.",
    });
  const grupo = acharGrupo(mensagem?.grupoId);
  if (!grupo)
    return send(socket, { type: "sala:erro", message: "Grupo não encontrado." });

  const chave = String(mensagem.chave ?? "");
  if (!CHAVES_DE_SALA.includes(chave))
    return send(socket, { type: "sala:erro", message: "Permissão desconhecida." });
  const alvo = String(mensagem.alvo ?? "");
  if (!alvoValido(alvo))
    return send(socket, { type: "sala:erro", message: "Alvo desconhecido." });

  const valor = lerValor(mensagem.valor);
  const proximas = { ...(grupo.permissoes ?? {}) };
  const doAlvo = { ...(proximas[alvo] ?? {}) };
  if (valor) doAlvo[chave] = valor;
  else delete doAlvo[chave];
  if (Object.keys(doAlvo).length > 0) proximas[alvo] = doAlvo;
  else delete proximas[alvo];
  const permissoes = limparPermissoesDeSala(proximas);

  gruposDasSalas = {
    grupos: (gruposDasSalas?.grupos ?? []).map((item) =>
      item.id === grupo.id ? comPermissoes(item, permissoes) : item,
    ),
    soltas: gruposDasSalas?.soltas ?? [],
  };
  salvarLayoutNoBanco();
  registro.info(
    "sala",
    `${socket.name} mudou "${chave}" de ${alvo} no grupo ${grupo.nome} para ${valor ?? "herdar"}`,
  );

  expulsarQuemPerdeuAcesso();
  anunciarGrupos();
  announceRooms();
  void enviarPermissoesDoGrupo(socket, { grupoId: grupo.id });
}

/**
 * Opção à parte, por sala: herdar (ou não) as exceções do grupo em que ela
 * está. Reversível — desligar volta a valer só o que está na própria sala.
 */
function definirHerancaDaSala(socket, mensagem) {
  const room = rooms.get(text(mensagem.code, 8).toUpperCase());
  if (!room)
    return send(socket, { type: "sala:erro", message: "Sala não encontrada." });
  if (!podeGerenciarSala(socket, room))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Você não pode mudar as permissões desta sala.",
    });

  const herdar = Boolean(mensagem.herdar);
  if (herdar && !grupoDaSala(gruposDasSalas, room.code))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Esta sala não está em nenhum grupo para herdar.",
    });

  room.herdaGrupo = herdar;
  if (salasDb)
    void salasDb
      .atualizar(room.code, { herdaGrupo: herdar })
      .catch((erro) =>
        console.error(
          `[salas] não consegui guardar a herança de ${room.code}:`,
          erro.message,
        ),
      );

  registro.info(
    "sala",
    `${socket.name} ${herdar ? "ligou" : "desligou"} a herança do grupo em ${room.code}`,
    { sala: room.code },
  );

  expulsarQuemPerdeuAcesso(room.code);
  announceRooms();
  void enviarPermissoesDaSala(socket, room.code);
}

/**
 * Depois de mexer em permissão (da sala ou do grupo), quem está dentro sem
 * poder mais ver sai: continuar ouvindo a sala seria a regra valendo só no
 * desenho.
 */
function expulsarQuemPerdeuAcesso(codigo = null) {
  for (const cliente of sockets.values()) {
    if (!cliente.roomCode) continue;
    if (codigo && cliente.roomCode !== codigo) continue;
    if (podeNaSalaDe(cliente, "acessar", cliente.roomCode)) continue;
    send(cliente, {
      type: "acesso-removido",
      code: cliente.roomCode,
      message: "Seu acesso a esta sala foi removido.",
    });
    leaveRoom(cliente, { announce: false });
  }
}

// ---- permissões por sala ---------------------------------------------------

/**
 * Devolve o mapa de exceções da sala mais quem pode ser alvo (cargos e contas).
 * Só responde a quem gerencia a sala: é a mesma checagem da escrita.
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
      contas?.cargosPublicos?.() ?? [],
      contas?.membrosPublicos?.() ?? [],
    ]);
    const grupo = grupoDaSala(gruposDasSalas, room.code);
    send(socket, {
      type: "sala:permissoes",
      code: room.code,
      permanente: Boolean(room.permanente),
      // As próprias exceções — a herança é uma camada por cima, não uma cópia.
      permissoes: room.permissoes ?? {},
      herdaGrupo: Boolean(room.herdaGrupo),
      grupo: grupo ? { id: grupo.id, nome: grupo.nome, permissoes: grupo.permissoes ?? {} } : null,
      catalogo: PERMISSOES_DE_SALA,
      cargos,
      membros,
    });
  } catch (erro) {
    console.error("[sala] permissões:", erro);
    send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Não consegui ler as permissões desta sala.",
    });
  }
}

/**
 * Define (permitir/negar) ou remove (null = herdar) uma exceção. Depois de
 * mudar, quem perdeu o acesso sai da sala: continuar ouvindo uma sala que não
 * pode mais ver seria a permissão valendo só no desenho.
 */
function definirPermissaoDaSala(socket, mensagem) {
  const room = rooms.get(text(mensagem.code, 8).toUpperCase());
  if (!room)
    return send(socket, { type: "sala:erro", message: "Sala não encontrada." });
  if (!podeGerenciarSala(socket, room))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Você não pode gerenciar as permissões desta sala.",
    });
  const chave = String(mensagem.chave ?? "");
  if (!CHAVES_DE_SALA.includes(chave))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Permissão desconhecida.",
    });
  const alvo = String(mensagem.alvo ?? "");
  if (!alvoValido(alvo))
    return send(socket, {
      type: "sala:erro",
      code: room.code,
      message: "Alvo desconhecido.",
    });

  const valor = lerValor(mensagem.valor);
  const proximas = { ...(room.permissoes ?? {}) };
  const doAlvo = { ...(proximas[alvo] ?? {}) };
  if (valor) doAlvo[chave] = valor;
  else delete doAlvo[chave];
  if (Object.keys(doAlvo).length > 0) proximas[alvo] = doAlvo;
  else delete proximas[alvo];
  room.permissoes = limparPermissoesDeSala(proximas);
  if (salasDb)
    void salasDb
      .atualizar(room.code, { permissoes: room.permissoes })
      .catch((erro) =>
        console.error(`[salas] não consegui guardar as permissões de ${room.code}:`, erro.message),
      );

  registro.info(
    "sala",
    `${socket.name} mudou "${chave}" de ${alvo} em ${room.code} para ${valor ?? "herdar"}`,
    { sala: room.code },
  );

  // Uma saída só para o caso: gente e bots. Antes havia uma cópia deste laço
  // aqui, e ela não conhecia o socket virtual do bot.
  expulsarQuemPerdeuAcesso(room.code);

  // A lista leva `podeConversar` e a sala recalculada para todo mundo.
  announceRooms();
  void enviarPermissoesDaSala(socket, room.code);
}

/**
 * Abre uma sala de texto para leitura e escrita, sem entrar na chamada. Não
 * vira membro: quem já está numa sala de voz continua nela.
 */
async function abrirSalaDeTexto(socket, mensagem, { senhaConferida = false } = {}) {
  const room = rooms.get(text(mensagem.code, 8).toUpperCase());
  if (!room)
    return send(socket, { type: "sala:erro", texto: true, message: "Sala não encontrada." });
  if (room.tipo !== "texto")
    return send(socket, {
      type: "sala:erro",
      texto: true,
      code: room.code,
      message: "Essa sala é de voz: entre por ela.",
    });
  if (!podeNaSalaDe(socket, "acessar", room.code))
    return send(socket, {
      type: "acesso-negado",
      code: room.code,
      message: "Você não tem acesso a esta sala.",
    });
  if (!senhaConferida && !ehBot(socket) && room.senha && !senhaConfere(room.senha, mensagem.password)) {
    const errada =
      mensagem.password !== undefined && mensagem.password !== null && mensagem.password !== "";
    if (errada)
      registro.aviso("sala", `senha errada na sala de texto ${room.code}: ${socket.name}`, {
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
    await chat.abrirLeitura(socket, room.code);
  } catch (erro) {
    console.error("[sala] abrir sala de texto:", erro);
    return send(socket, {
      type: "sala:erro",
      texto: true,
      code: room.code,
      message: "Não consegui abrir o chat desta sala.",
    });
  }
  registro.info("sala", `${socket.name} abriu a sala de texto ${room.code}`, {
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
    podeConversar: podeNaSalaDe(socket, "conversar", room.code),
    gerenciar: podeGerenciarSala(socket, room),
  });
}

/**
 * Apaga a sala de vez (memória, banco e chat). Só quem gerencia, e nunca as
 * três padrão. Quem estava dentro recebe `sala-apagada` e sai.
 */
function apagarSala(socket, mensagem) {
  const room = rooms.get(text(mensagem.code, 8).toUpperCase());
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

  // Quem apaga uma sala de texto não está dentro dela (é canal): o aviso de
  // confirmação vai direto para quem pediu.
  if (socket.roomCode !== room.code)
    send(socket, { type: "sala-apagada", code: room.code, message: "Esta sala foi apagada." });

  removerSala(room);
  registro.info("sala", `${socket.name} apagou ${room.code}`, { sala: room.code });
  announceRooms();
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
  // Matriz de rotas: /api desconhecida é 404 JSON, nunca o index do SPA.
  const urlDoPedido = new URL(
    request.url,
    `http://${request.headers.host || "localhost"}`,
  );
  if (politicaHttp(request.method, urlDoPedido.pathname).acesso === "inexistente")
    return response
      .writeHead(404, { "Content-Type": "application/json; charset=utf-8" })
      .end(JSON.stringify({ erro: "Não encontrado." }));
  if (request.url?.startsWith("/api/bots")) {
    if (bots && (await bots.aoHttp(request, response))) return;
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
  // Config de runtime: o cliente lê o idioma padrão da instância sem rebuild.
  if (requestPath === "/config.js") {
    response.writeHead(200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return response.end(
      `window.__VERTICE_IDIOMA__ = ${JSON.stringify(idiomaDaInstancia())};`,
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
        send(socket, { type: "rooms", rooms: roomList(socket) });
        // O cliente precisa saber como entrar: modo local (contas em memória,
        // sem cargos), modo servidor (JWT, Google, convidado) e os limites.
        send(socket, {
          type: "auth-config",
          ...(contas?.capacidades ?? {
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
      // Cobertura de rotas: toda mensagem conhecida tem política; o que não
      // estiver na matriz é recusado antes de chegar em qualquer módulo.
      const decisao = autorizarMensagem(socket, message, { contas });
      if (decisao.negado) {
        // Cargos e membros têm um erro próprio: a tela de gerenciamento mostra
        // o motivo no painel, não como aviso solto.
        if (
          String(message.type).startsWith("cargo:") ||
          String(message.type).startsWith("membro:")
        )
          return send(socket, {
            type: "conta:erro",
            message: decisao.mensagem,
            codigo: "permissao",
          });
        return send(socket, { type: "error", message: decisao.mensagem });
      }
      if (contas && (await contas.aoMensagem(socket, message))) return;
      await handleClientMessage(socket, message);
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
    contas?.aoDesconectar(socket);
    // Offline também é mudança de lista — inclusive para quem só estava
    // lendo um canal e não tem sala de voz.
    void anunciarPessoas();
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
        sid: socket.sid ?? null,
        conta: socket.conta ?? null,
        // A lista de quem enxerga o canal continua aberta depois da queda.
        pessoasDe: socket.pessoasDe ?? null,
        expira: Date.now() + tempoDeRetomada,
      };
      sessao.relogio = setTimeout(() => encerrarSessao(token), tempoDeRetomada);
      sessoes.set(token, sessao);
      return;
    }
    leaveRoom(socket);
  });
}

async function handleClientMessage(socket, message) {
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
      // A sessão da conta continua a mesma: o JWT das rotas HTTP volta a
      // apontar para este socket.
      socket.sid = sessao.sid ?? null;
      socket.conta = sessao.conta ?? null;
      socket.pessoasDe = sessao.pessoasDe ?? null;
      socket.token = randomUUID();
      sockets.set(socket.id, socket);
      membro.socket = socket;
      await contas?.aoRetomar(socket);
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
          podeConversar: podeNaSalaDe(socket, "conversar", room.code),
          gerenciar: podeGerenciarSala(socket, room),
        },
        peers: roomSnapshot(room, socket),
      });
      send(socket, { type: "rooms", rooms: roomList(socket) });
      // Voltou: a conta está online de novo para quem está vendo a lista.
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
        registro.aviso("conta", `login recusado: ${username}`, { ip: socket.ip });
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
          // Conta em memória também tem nick e prazo: o modo local é o app
          // desktop, e a aba Conta precisa se comportar igual nos dois modos.
          exibicao: null,
          usuarioTrocadoEm: null,
          criadaEm: Date.now(),
        };
      users.set(username, user);
      socket.user = user;
      socket.name = nomeVisivelDaContaLocal(user);
      registro.info("conta", `${message.type === "register" ? "conta criada" : "login"}: ${username}`, {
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
    // Daqui para baixo tudo exige identidade: sem isso entravam membros
    // anônimos, que os outros viam como "undefined".
    if (!socket.name)
      return send(socket, {
        type: "error",
        message: "Entre com um nome antes de usar as salas.",
      });
    // Sair: sem isso o socket continuava com o nome antigo mesmo depois de o
    // cliente limpar a sessão, e a pessoa seguia aparecendo na lista.
    if (message.type === "logout") {
      leaveRoom(socket);
      socket.name = null;
      socket.user = null;
      send(socket, { type: "deslogado" });
      announceRooms();
      void anunciarPessoas();
      return;
    }
    // Identidade da conta em memória. No modo servidor quem responde a estas
    // duas é o módulo de contas, antes de a mensagem chegar aqui.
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
        const exibicao = limparExibicao(message.exibicao);
        if (!exibicao)
          return erroDeIdentidade(
            socket,
            message.type,
            "O nome de exibição vai de 2 a 20 caracteres: letras, números, espaço, ponto, hífen ou sublinhado.",
          );
        const chave = exibicao.toLowerCase();
        const ocupado = [...users.values()].some(
          (outro) =>
            outro !== user &&
            (outro.username === chave ||
              (outro.exibicao ?? "").toLowerCase() === chave),
        );
        if (ocupado)
          return erroDeIdentidade(
            socket,
            message.type,
            "Já existe alguém com esse nome.",
            "conflito",
          );
        user.exibicao = exibicao;
        registro.info("conta", `exibição: ${user.username} → ${exibicao}`);
        aplicarNomeLocal(user);
        return;
      }
      const proximaEm = proximaTrocaDeUsuario(
        { usuario_trocado_em: user.usuarioTrocadoEm, criada_em: user.criadaEm },
        { dias: trocaDeUsuarioDias, agora: Date.now() },
      );
      if (proximaEm)
        return erroDeIdentidade(
          socket,
          message.type,
          `O nome de usuário muda a cada ${trocaDeUsuarioDias} dias. ` +
            `Faltam ${diasAte(proximaEm)} dia(s).`,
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
      // A senha atual, como no modo servidor: um socket aberto não basta.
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
      registro.info("conta", `login trocado para ${usuario}`, { ip: socket.ip });
      aplicarNomeLocal(user);
      return;
    }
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
    // Comandos dos bots que escrevem no canal — o autocompletar do compositor.
    // Não é permissão: quem vê a sala pode ver os comandos dela.
    if (message.type === "sala:comandos") {
      const code = text(message.code, 8).toUpperCase();
      const room = rooms.get(code);
      if (!room || !podeNaSalaDe(socket, "acessar", room.code))
        return send(socket, { type: "sala:comandos", code, bots: [] });
      const lista = (await bots?.comandosDaSala?.(code)) ?? [];
      return send(socket, { type: "sala:comandos", code, bots: lista });
    }
    // Clique num botão do card de um bot: vira o evento `interaction.created`
    // no programa dele. Só quem está na sala clica, e só botão que ele anunciou.
    if (message.type === "bot:acao") {
      const code = text(message.sala, 8).toUpperCase();
      const alvo = String(message.bot ?? "").replace(/^bot:/, "");
      const acao = String(message.action ?? "");
      const responder = (ok, erro) =>
        send(socket, {
          type: "bot:acao:resultado",
          bot: alvo,
          sala: code,
          action: acao,
          ok,
          ...(erro ? { erro } : {}),
        });
      const room = rooms.get(code);
      if (!socket.name) return responder(false, "Entre com um nome antes.");
      if (!room) return responder(false, "Sala não encontrada.");
      if (socket.roomCode !== room.code)
        return responder(false, "Você não está nesta sala.");
      if (!podeNaSalaDe(socket, "acessar", room.code))
        return responder(false, "Você não tem acesso a esta sala.");
      if (!room.members.has(`bot:${alvo}`))
        return responder(false, "O bot não está nesta sala.");
      if (!podeClicarNoBot(socket))
        return responder(false, "Calma: muitos cliques seguidos.");
      if (!bots?.acionar) return responder(false, "Os bots estão desligados.");
      const resultado = bots.acionar(alvo, {
        action: acao,
        sala: room.code,
        autor: { id: socket.conta?.id ?? null, nome: socket.name },
      });
      if (!resultado?.ok)
        return responder(false, resultado?.erro ?? "O bot não respondeu.");
      registro.info("bot", `${socket.name} usou "${acao}" do bot ${alvo} em ${code}`, {
        sala: code,
        bot: alvo,
      });
      return responder(true);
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
      // A barra lateral mostra o estado de cada participante de todas as salas.
      announceRooms();
      return;
    }
    if (message.type === "signal") {
      // Fora de uma sala `roomCode` é null nos dois lados, e `null === null`
      // deixava qualquer socket injetar sinalização em qualquer outro.
      if (!socket.roomCode) return;
      const destino = text(message.to, 64);
      // O bot não está no mapa de sockets reais: o módulo de bots responde pelo
      // socket virtual dele, que é membro da sala como qualquer um.
      const target = sockets.get(destino) ?? bots?.socketDe(destino);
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
  const websocket = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  websocket.on("connection", (socket, pedido) => handleConnection(socket, pedido));
  // O `upgrade` é roteado por caminho: `/bots/gateway` é do módulo de bots, o
  // resto é a sinalização de sempre. Com `{ server }`, o ws trataria de todos e
  // o gateway nunca veria o seu.
  server.on("upgrade", (pedido, socket, head) => {
    if (bots && bots.aoUpgrade(pedido, socket, head)) return;
    websocket.handleUpgrade(pedido, socket, head, (ws) =>
      websocket.emit("connection", ws, pedido),
    );
  });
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
    // A aba Bots só aparece com o módulo aberto; as salas alimentam o formulário.
    bots,
    salas: () =>
      [...rooms.values()].map((sala) => ({
        code: sala.code,
        name: sala.name,
        tipo: sala.tipo ?? "voz",
      })),
    senha: process.env.VERTICE_ADMIN_SENHA,
    hostsPermitidos: String(process.env.VERTICE_ADMIN_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean),
  });
  try {
    const { porta: portaAberta } = await admin.abrir({
      porta: Number(porta),
      host: process.env.VERTICE_ADMIN_HOST || "127.0.0.1",
    });
    admin.porta = portaAberta;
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
  auth,
} = {}) {
  const configDeContas = configuracaoDeContas(process.env, auth);
  await iniciarRegistro(opcoesDoChat?.dados);
  await iniciarContas({ dados: opcoesDoChat?.dados, config: configDeContas });
  if (configDeContas.modo === "local")
    registro.info("contas", "modo local: contas em memória; cargos desligados");
  // Antes do chat: a faxina de órfãos do chat usa a lista de salas.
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
        // O painel, quando aberto: `painel.porta` diz onde (útil em teste e no
        // app empacotado).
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
                await contas?.encerrar();
                contas = null;
                await salasDb?.encerrar();
                salasDb = null;
                await chat?.encerrar();
                chat = null;
                await efeitos?.encerrar();
                efeitos = null;
                await bots?.encerrar();
                bots = null;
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
