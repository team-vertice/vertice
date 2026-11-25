// Coverage matrix: every route HTTP and every WebSocket message has a policy stated here.
// Whatever is not in the matrix is denied — and the suite of tests run through these same
// lists, so a new route without policy fails.
//
// `permissao` is only valid in server mode; in local mode the behavior is that of always
// (authenticated by socket.name, no titles).
import { can } from "./roles.js";

export const HTTP_ROUTES = [
  { metodo: "GET", padrao: /^\/api\/downloads$/, acesso: "publico" },
  // Bots: the bot token (`Authorization: Bot vtb_…`) is valid as a credential. A short session
  // is what the SDK uses after the first pair.
  { metodo: "GET", padrao: /^\/api\/bots\/gateway$/, acesso: "bot" },
  { metodo: "POST", padrao: /^\/api\/bots\/session$/, acesso: "bot" },
  { metodo: "GET", padrao: /^\/api\/bots\/me$/, acesso: "bot" },
  {
    metodo: "GET",
    padrao: /^\/api\/bots\/channels\/[A-Za-z0-9_-]{1,8}\/messages$/,
    acesso: "bot",
  },
  {
    metodo: "POST",
    padrao: /^\/api\/bots\/channels\/[A-Za-z0-9_-]{1,8}\/messages$/,
    acesso: "bot",
  },
  { metodo: "DELETE", padrao: /^\/api\/bots\/messages\/[\w-]+$/, acesso: "bot" },
  // Webhook: the secret in URL is the credential (there is no bot header here).
  {
    metodo: "POST",
    padrao: /^\/api\/bots\/webhook\/[A-Za-z0-9_-]{20,}$/,
    acesso: "publico",
  },
  { metodo: "POST", padrao: /^\/chat\/arquivos$/, acesso: "jwt" },
  { metodo: "GET", padrao: /^\/chat\/arquivos\/[^/]+$/, acesso: "assinatura" },
  { metodo: "POST", padrao: /^\/efeitos$/, acesso: "jwt" },
  { metodo: "GET", padrao: /^\/efeitos\/[^/]+$/, acesso: "publico" },
  { metodo: "GET", padrao: /^\/baixar\/[^/]+\/[^/]+$/, acesso: "publico" },
];

/**
 * Decides what to do with a HTTP order before any module.
 * - `inexistente`: 404 JSON (never return the index of SPA in /api).
 * - `modulo`: the module of that prefix responds (and returns 404 if it is not its own).
 * - `publico`/`jwt`/`assinatura`: documented in the matrix.
 */
export function httpPolicy(method, pathname) {
  const themeRoute =
    pathname === "/api/themes" || pathname.startsWith("/api/themes/");
  if (
    pathname === "/api" ||
    (pathname.startsWith("/api/") &&
      pathname !== "/api/downloads" &&
      !themeRoute &&
      !pathname.startsWith("/api/bots/"))
  )
    return { acesso: "inexistente" };
  for (const route of HTTP_ROUTES)
    if (route.metodo === method && route.padrao.test(pathname)) return route;
  // Our prefix, unknown path: the module responds 404 (it knows the routes for real).
  if (pathname.startsWith("/api/bots/")) return { acesso: "modulo" };
  if (pathname.startsWith("/chat/") || pathname.startsWith("/efeitos"))
    return { acesso: "modulo" };
  return { acesso: "publico" };
}

export const MESSAGES = {
  // Handshake and measurement: public on purpose.
  cliente: { acesso: "publico" },
  eco: { acesso: "publico" },
  pong: { acesso: "publico" },

  // Prohibited. Rate limit is on the service, not here.
  register: { acesso: "publico" },
  login: { acesso: "publico" },
  guest: { acesso: "publico" },
  autenticar: { acesso: "publico" },
  renovar: { acesso: "publico" },
  "google:desafio": { acesso: "publico" },
  "login:google": { acesso: "publico" },
  retomar: { acesso: "publico" },
  logout: { acesso: "autenticado" },

  // Identity of the account itself: nickname and login. Only the person himself moves — there
  // is no target in the message, the server uses the socket account.
  "conta:exibicao": { acesso: "autenticado" },
  "conta:usuario": { acesso: "autenticado" },
  "conta:idioma": { acesso: "autenticado" },

  // Rooms and media.
  "create-room": { acesso: "autenticado" },
  "join-room": { acesso: "autenticado" },
  "leave-room": { acesso: "autenticado" },
  // Moving between voice rooms: moving yourself is always allowed; moving someone else
  // requires `mover_membros`, checked on the server with the target and destination.
  "mover-membro": { acesso: "autenticado" },
  // The concrete action decides which permission (ban/mute/deafen); the server checks it
  // after resolving the target and the hierarchy.
  "moderacao:usuario": { acesso: "autenticado" },
  presence: { acesso: "autenticado" },
  status: { acesso: "autenticado" },
  // Click on a button on a bot's card: the room and button are checked in the server, which is
  // the one who knows the room and the status of the bot.
  "bot:acao": { acesso: "autenticado" },
  // Channel bot commands: only those who see the room ask (checked on the server).
  "sala:comandos": { acesso: "autenticado" },
  signal: { acesso: "autenticado" },
  shake: { acesso: "autenticado" },

  // Permissions per room. The matrix only requires identity: who can change a room depends on
  // the room (Owner, Administrator, `gerenciar_salas` or creator), and this check is on the
  // server, which knows the room map.
  "sala:permissoes": { acesso: "autenticado" },
  "sala:permissao": { acesso: "autenticado" },
  "sala:herdar": { acesso: "autenticado" },
  // Virtual LAN: identity is enough here; the server checks room management or
  // the `gerenciar_rede`/`usar_rede` exceptions.
  "sala:rede:definir": { acesso: "autenticado" },
  "sala:rede:entrar": { acesso: "autenticado" },
  "sala:rede:conexao": { acesso: "autenticado" },
  // Group permissions: Owner/Administrator only, checked on the server.
  "sala:grupo:permissoes": { acesso: "autenticado" },
  "sala:grupo:permissao": { acesso: "autenticado" },
  "sala:apagar": { acesso: "autenticado" },
  "sala:abrir": { acesso: "autenticado" },
  // Sidebar groups: reading for those who are logged in; writing depends profile
  // (Owner/Administrator), checked on the server.
  "sala:grupos": { acesso: "autenticado" },
  "sala:grupos:salvar": { acesso: "autenticado" },
  // Who sees the channel: the access check is on the server, which knows the room exceptions.
  "sala:pessoas": { acesso: "autenticado" },
  "pessoas:servidor": { acesso: "autenticado" },

  // Chat.
  "chat:historico": { acesso: "autenticado" },
  "chat:espiar": { acesso: "autenticado" },
  "chat:parar-de-espiar": { acesso: "autenticado" },
  "chat:enviar": { acesso: "autenticado" },
  // Pin is a room permission: the chat service resolves the global moderator or the
  // room's `fixar_mensagens` exception. Requiring `moderar_chat` here would make the
  // room exception unreachable.
  "chat:fixar": { acesso: "autenticado" },
  "chat:apagar": { acesso: "autenticado" },

  // Efeitos.
  "efeito:listar": { acesso: "autenticado" },
  "efeito:tocar": { acesso: "autenticado" },
  "efeito:remover": {
    acesso: "autenticado",
    permissoes: ["gerenciar_efeitos"],
  },

  // Cargos e membros.
  "cargo:listar": { acesso: "autenticado" },
  "cargo:criar": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "cargo:editar": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "cargo:remover": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "cargo:reordenar": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos"],
  },
  "membro:listar": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos", "gerenciar_membros"],
  },
  "membro:cargos": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos", "gerenciar_membros"],
  },
  "membro:atribuir": {
    acesso: "autenticado",
    permissoes: ["gerenciar_membros"],
  },
  "membro:retirar": {
    acesso: "autenticado",
    permissoes: ["gerenciar_membros"],
  },
};

export const KNOWN_ROUTES = HTTP_ROUTES;
export const KNOWN_MESSAGES = Object.keys(MESSAGES);

/**
 * WebSocket central guard. Returns `{ negado, mensagem }`; who calls only
 * sends the error. Authentication is by socket identity, already established in the
 * login — JWT is not renewed for each message.
 */
export function authorizeMessage(socket, message, { contas: accounts = null } = {}) {
  const rule = MESSAGES[String(message?.type ?? "")];
  if (!rule)
    return { negado: true, mensagem: "Não entendi essa mensagem." };
  if (rule.acesso === "publico") return { negado: false };
  if (!socket?.name)
    return {
      negado: true,
      mensagem: "Entre com um nome antes de usar as salas.",
    };
  if (accounts && rule.permissoes?.length) {
    const profile = socket.conta;
    const allowed =
      profile &&
      (profile.dono ||
        profile.permissoes?.includes("administrador") ||
        rule.permissoes.some((key) => can(profile.permissoes, key)));
    if (!allowed)
      return {
        negado: true,
        mensagem: "Você não tem permissão para isso.",
      };
  }
  return { negado: false };
}
