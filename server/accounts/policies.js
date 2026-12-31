// Coverage matrix: every route HTTP and every WebSocket message has a policy stated here.
// Whatever is not in the matrix is denied — and the suite of tests run through these same
// lists, so a new route without policy fails.
//
// `permissao` is only valid in server mode; in local mode the behavior is that of always
// (authenticated by socket.name, no titles).
import { can } from "./roles.js";

export const HTTP_ROUTES = [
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
  // Home screen content is public: it is shown before login, like the server
  // name and the room list entry screen. Editing requires an account JWT; the
  // handler also checks the administrator permission.
  { metodo: "GET", padrao: /^\/api\/home$/, acesso: "publico" },
  { metodo: "GET", padrao: /^\/api\/releases$/, acesso: "publico" },
  { metodo: "PUT", padrao: /^\/api\/home$/, acesso: "jwt" },
  { metodo: "POST", padrao: /^\/api\/home\/asset$/, acesso: "jwt" },
  // Community visual apps: public catalog/files; uploads and moderation
  // authenticate inside the handler (local host allowed in desktop mode).
  { metodo: "GET", padrao: /^\/api\/apps$/, acesso: "publico" },
  { metodo: "GET", padrao: /^\/api\/apps\/recent$/, acesso: "publico" },
  { metodo: "GET", padrao: /^\/api\/apps\/official$/, acesso: "publico" },
  {
    metodo: "GET",
    padrao: /^\/api\/apps\/storage\/[a-z0-9-]{2,32}\/[A-Za-z0-9._-]{1,64}$/,
    acesso: "jwt",
  },
  {
    metodo: "PUT",
    padrao: /^\/api\/apps\/storage\/[a-z0-9-]{2,32}\/[A-Za-z0-9._-]{1,64}$/,
    acesso: "jwt",
  },
  {
    metodo: "DELETE",
    padrao: /^\/api\/apps\/storage\/[a-z0-9-]{2,32}\/[A-Za-z0-9._-]{1,64}$/,
    acesso: "jwt",
  },
  {
    metodo: "GET",
    padrao: /^\/api\/apps\/[a-z0-9-]{2,32}\/reviews$/,
    acesso: "publico",
  },
  {
    metodo: "POST",
    padrao: /^\/api\/apps\/[a-z0-9-]{2,32}\/reviews$/,
    acesso: "jwt",
  },
  {
    metodo: "POST",
    padrao: /^\/api\/apps\/[a-z0-9-]{2,32}\/reports$/,
    acesso: "jwt",
  },
  { metodo: "POST", padrao: /^\/api\/apps$/, acesso: "jwt" },
  { metodo: "GET", padrao: /^\/api\/apps\/submissions$/, acesso: "jwt" },
  {
    metodo: "POST",
    padrao: /^\/api\/apps\/[a-z0-9-]{2,32}\/(?:approve|reject)$/,
    acesso: "jwt",
  },
  {
    metodo: "PATCH",
    padrao: /^\/api\/apps\/[a-z0-9-]{2,32}$/,
    acesso: "jwt",
  },
  {
    metodo: "DELETE",
    padrao: /^\/api\/apps\/[a-z0-9-]{2,32}$/,
    acesso: "jwt",
  },
  { metodo: "POST", padrao: /^\/chat\/arquivos$/, acesso: "jwt" },
  { metodo: "GET", padrao: /^\/chat\/arquivos\/[^/]+$/, acesso: "assinatura" },
  { metodo: "POST", padrao: /^\/efeitos$/, acesso: "jwt" },
  { metodo: "GET", padrao: /^\/efeitos\/[^/]+$/, acesso: "publico" },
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
  const homeRoute =
    pathname === "/api/home" || pathname === "/api/home/asset";
  const releaseRoute = pathname === "/api/releases";
  const appRoute =
    pathname === "/api/apps" || pathname.startsWith("/api/apps/");
  if (
    pathname === "/api" ||
    (pathname.startsWith("/api/") &&
      !themeRoute &&
      !homeRoute &&
      !appRoute &&
      !releaseRoute &&
      !pathname.startsWith("/api/bots/"))
  )
    return { acesso: "inexistente" };
  for (const route of HTTP_ROUTES)
    if (route.metodo === method && route.padrao.test(pathname)) return route;
  // Our prefix, unknown path: the module responds 404 (it knows the routes for real).
  if (pathname.startsWith("/api/bots/")) return { acesso: "modulo" };
  if (pathname === "/api/apps" || pathname.startsWith("/api/apps/"))
    return { acesso: "modulo" };
  if (pathname.startsWith("/chat/") || pathname.startsWith("/efeitos"))
    return { acesso: "modulo" };
  return { acesso: "publico" };
}

export const MESSAGES = {
  // Handshake and measurement: public on purpose.
  client: { acesso: "publico" },
  echo: { acesso: "publico" },
  pong: { acesso: "publico" },

  // Prohibited. Rate limit is on the service, not here.
  register: { acesso: "publico" },
  login: { acesso: "publico" },
  guest: { acesso: "publico" },
  authenticate: { acesso: "publico" },
  renew: { acesso: "publico" },
  "google:challenge": { acesso: "publico" },
  "login:google": { acesso: "publico" },
  "login:central": { acesso: "publico" },
  resume: { acesso: "publico" },
  logout: { acesso: "autenticado" },

  // Identity of the account itself: nickname and login. Only the person himself moves — there
  // is no target in the message, the server uses the socket account.
  "account:display": { acesso: "autenticado" },
  "account:username": { acesso: "autenticado" },
  "account:language": { acesso: "autenticado" },
  "account:central:unlink": { acesso: "autenticado" },

  // Rooms and media.
  "create-room": { acesso: "autenticado" },
  "join-room": { acesso: "autenticado" },
  "leave-room": { acesso: "autenticado" },
  // Moving between voice rooms: moving yourself is always allowed; moving someone else
  // requires `mover_membros`, checked on the server with the target and destination.
  "move:member": { acesso: "autenticado" },
  // The concrete action decides which permission (ban/mute/deafen); the server checks it
  // after resolving the target and the hierarchy.
  "moderation:user": { acesso: "autenticado" },
  presence: { acesso: "autenticado" },
  status: { acesso: "autenticado" },
  // Click on a button on a bot's card: the room and button are checked in the server, which is
  // the one who knows the room and the status of the bot.
  "bot:action": { acesso: "autenticado" },
  // Channel bot commands: only those who see the room ask (checked on the server).
  "room:commands": { acesso: "autenticado" },
  signal: { acesso: "autenticado" },
  shake: { acesso: "autenticado" },

  // Permissions per room. The matrix only requires identity: who can change a room depends on
  // the room (Owner, Administrator, `gerenciar_salas` or creator), and this check is on the
  // server, which knows the room map.
  "room:permissions": { acesso: "autenticado" },
  "room:permission": { acesso: "autenticado" },
  "room:inherit": { acesso: "autenticado" },
  // Virtual LAN: identity is enough here; the server checks room management or
  // the `gerenciar_rede`/`usar_rede` exceptions.
  "room:network:set": { acesso: "autenticado" },
  "room:network:join": { acesso: "autenticado" },
  "room:network:status": { acesso: "autenticado" },
  // Group permissions: Owner/Administrator only, checked on the server.
  "room:group:permissions": { acesso: "autenticado" },
  "room:group:permission": { acesso: "autenticado" },
  "room:delete": { acesso: "autenticado" },
  "room:open": { acesso: "autenticado" },
  // Sidebar groups: reading for those who are logged in; writing depends profile
  // (Owner/Administrator), checked on the server.
  "room:groups": { acesso: "autenticado" },
  "room:groups:save": { acesso: "autenticado" },
  // Who sees the channel: the access check is on the server, which knows the room exceptions.
  "room:people": { acesso: "autenticado" },
  "server:people": { acesso: "autenticado" },

  // Chat.
  "chat:history": { acesso: "autenticado" },
  "chat:peek": { acesso: "autenticado" },
  "chat:stop-peeking": { acesso: "autenticado" },
  "chat:send": { acesso: "autenticado" },
  // Pin is a room permission: the chat service resolves the global moderator or the
  // room's `fixar_mensagens` exception. Requiring `moderar_chat` here would make the
  // room exception unreachable.
  "chat:pin": { acesso: "autenticado" },
  "chat:delete": { acesso: "autenticado" },

  // Efeitos.
  "effect:list": { acesso: "autenticado" },
  "effect:play": { acesso: "autenticado" },
  "effect:remove": {
    acesso: "autenticado",
    permissoes: ["gerenciar_efeitos"],
  },

  // Apps visuais da sala: pertencer à sala e `usar_apps` são verificados pelo
  // módulo de apps, que conhece a sessão ativa de cada sala.
  "app:start": { acesso: "autenticado" },
  "app:join": { acesso: "autenticado" },
  "app:leave": { acesso: "autenticado" },
  "app:end": { acesso: "autenticado" },
  "app:message": { acesso: "autenticado" },
  "app:snapshot": { acesso: "autenticado" },

  // Cargos e membros.
  "role:list": { acesso: "autenticado" },
  "role:create": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "role:edit": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "role:remove": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "role:reorder": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos"],
  },
  "member:list": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos", "gerenciar_membros"],
  },
  "member:roles": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos", "gerenciar_membros"],
  },
  "member:assign": {
    acesso: "autenticado",
    permissoes: ["gerenciar_membros"],
  },
  "member:remove": {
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
export function authorizeMessage(socket, message, { accounts = null } = {}) {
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
