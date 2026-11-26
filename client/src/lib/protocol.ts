// Wire protocol: the client speaks English; the rest of the app keeps the
// historical internal names. Context-specific names avoid the `name`/`text`
// collisions (`guestName`, `roomName`, `userName`, `messageText`).
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export type WireClientMessage = Record<string, unknown>;
export type WireServerMessage = Record<string, unknown>;

const TYPE_TO_WIRE: Record<string, string> = {
  retomar: "resume",
  renovar: "renew",
  autenticar: "authenticate",
  "conta:perfil": "account:profile",
  "conta:erro": "account:error",
  "conta:displayName": "account:display",
  "conta:userName": "account:username",
  "conta:idioma": "account:language",
  "role:lista": "role:listed",
  "role:criado": "role:created",
  "role:atualizado": "role:updated",
  "role:removido": "role:removed",
  "role:listar": "role:list",
  "role:criar": "role:create",
  "role:editar": "role:edit",
  "role:remover": "role:remove",
  "role:reordenar": "role:reorder",
  "membro:lista": "member:listed",
  "membro:atualizado": "member:updated",
  "membro:listar": "member:list",
  "membro:roles": "member:roles",
  "membro:atribuir": "member:assign",
  "membro:retirar": "member:remove",
  "efeito:lista": "effect:listed",
  "efeito:novo": "effect:new",
  "efeito:removido": "effect:removed",
  "efeito:tocou": "effect:played",
  "efeito:listar": "effect:list",
  "efeito:tocar": "effect:play",
  "efeito:remover": "effect:remove",
  "room:permissions": "room:permissions",
  "room:permission": "room:permission",
  "room:group:permissions": "room:group:permissions",
  "room:group:permission": "room:group:permission",
  "room:groups": "room:groups",
  "room:groups:save": "room:groups:save",
  "room:delete": "room:delete",
  "room:open": "room:open",
  "room:people": "room:people",
  "server:people": "server:people",
  "room:commands": "room:commands",
  "room:error": "room:error",
  "room:inherit": "room:inherit",
  "room:network:set": "room:network:set",
  "room:network:join": "room:network:join",
  "room:network:status": "room:network:status",
  "room:network:state": "room:network:state",
  "room:network:credentials": "room:network:credentials",
  "move:member": "move:member",
  "member:moved": "member:moved",
  "moderacao:usuario": "moderation:user",
  "moderacao:estado": "moderation:state",
  "moderacao:resultado": "moderation:result",
  "room:opened": "room:opened",
  "room-deleted": "room-deleted",
  "password-required": "password-required",
  "access-denied": "access-denied",
  "access-removed": "access-removed",
  "session-expired": "session-expired",
  "retomada-falhou": "resume-failed",
  retomado: "resumed",
  incompativel: "incompatible",
  deslogado: "logged-out",
  "google:desafio": "google:challenge",
  "bot:acao": "bot:action",
  "bot:acao:resultado": "bot:action:result",
  "chat:mensagem": "chat:message",
  "chat:fixacao": "chat:pinned",
  "chat:excluida": "chat:deleted",
  "chat:previa": "chat:preview",
  "chat:removidas": "chat:removed",
  "chat:erro": "chat:error",
  "chat:historico": "chat:history",
  "chat:espiar": "chat:peek",
  "chat:parar-de-espiar": "chat:stop-peeking",
  "chat:enviar": "chat:send",
  "chat:fixar": "chat:pin",
  "chat:apagar": "chat:deleteMessage",
};

const TYPE_TO_INTERNAL = Object.fromEntries(
  Object.entries(TYPE_TO_WIRE).map(([internal, english]) => [english, internal]),
);

const BASE_TO_WIRE: Record<string, string> = {
  tipo: "kind",
  sala: "room",
  para: "to",
  movido: "moved",
  salas: "rooms",
  protected: "protected",
  temporary: "temporary",
  canChat: "canChat",
  canAttach: "canAttach",
  canReadHistory: "canReadHistory",
  canSpeak: "canSpeak",
  canCamera: "canCamera",
  canShareScreen: "canShareScreen",
  canUseEffects: "canUseEffects",
  manage: "manage",
  accountId: "accountId",
  owner: "owner",
  guest: "guest",
  permissoes: "permissions",
  herdaGrupo: "inheritsGroup",
  grupo: "group",
  grupos: "groups",
  soltas: "loose",
  catalogo: "catalog",
  chave: "key",
  rotulo: "label",
  descricao: "description",
  pessoas: "people",
  erro: "error",
  codigo: "errorCode",
  motivo: "reason",
  tentativaErrada: "wrongAttempt",
  modo: "mode",
  registro: "registration",
  senhaMinima: "minPassword",
  convidados: "guests",
  expiracaoAcessoMs: "accessExpiryMs",
  expiracaoRefreshMs: "refreshExpiryMs",
  expiracaoConvidadoMs: "guestExpiryMs",
  trocaDeUsuarioDias: "usernameChangeDays",
  acesso: "access",
  expiraEm: "expiresAt",
  refreshExpiraEm: "refreshExpiresAt",
  perfil: "profile",
  protocolo: "protocol",
  versao: "version",
  desafio: "challenge",
  credencial: "credential",
  idioma: "language",
  alvo: "target",
  valor: "value",
  herdar: "inherit",
  autor: "author",
  autorId: "authorId",
  autorBot: "authorIsBot",
  autorVoz: "authorVoice",
  mensagem: "message",
  antesDe: "before",
  criadaEm: "createdAt",
  fixadaEm: "pinnedAt",
  fixadaPor: "pinnedBy",
  previa: "preview",
  temMais: "hasMore",
  arquivo: "attachment",
  tamanho: "size",
  titulo: "title",
  imagem: "image",
  cor: "color",
  icone: "icon",
  posicao: "position",
  sistema: "system",
  roles: "roles",
  meuCargoMaximo: "myMaxRole",
  membro: "member",
  membros: "members",
  efeito: "effect",
  efeitos: "effects",
  role: "role",
  userName: "userName",
  senha: "password",
  displayName: "displayName",
  comSenha: "hasPassword",
  troca: "usernameChange",
};

const BASE_TO_INTERNAL = Object.fromEntries(
  Object.entries(BASE_TO_WIRE).map(([internal, english]) => [english, internal]),
);

const VALUE_TO_WIRE: Record<string, string> = {
  voz: "voice",
  texto: "text",
  arquivo: "file",
  servidor: "server",
  aberto: "open",
  fechado: "closed",
  expirada: "expired",
  revogada: "revoked",
  reuso: "reuse",
  permitir: "allow",
  negar: "deny",
};

const VALUE_TO_INTERNAL = Object.fromEntries(
  Object.entries(VALUE_TO_WIRE).map(([internal, english]) => [english, internal]),
);

const ENUM_KEYS = new Set(["tipo", "kind", "modo", "mode", "registro", "registration", "motivo", "reason"]);

function base(value: unknown, keys: Record<string, string>, values: Record<string, string>): unknown {
  if (Array.isArray(value)) return value.map((item) => base(item, keys, values));
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const translated = keys[key] ?? key;
    const child = base(item, keys, values);
    out[translated] =
      ENUM_KEYS.has(translated) && typeof child === "string" && Object.prototype.hasOwnProperty.call(values, child)
        ? values[child]
        : child;
  }
  return out;
}

type Direction = "wire" | "internal";

function permissionTable(value: unknown, direction: Direction): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [target, rules] of Object.entries(value)) {
    const name =
      direction === "wire"
        ? target.startsWith("cargo:")
          ? `role:${target.slice(6)}`
          : target.startsWith("conta:")
            ? `account:${target.slice(6)}`
            : target
        : target.startsWith("role:")
          ? `cargo:${target.slice(5)}`
          : target.startsWith("account:")
            ? `conta:${target.slice(8)}`
            : target;
    if (!rules || typeof rules !== "object" || Array.isArray(rules)) {
      out[name] = rules;
      continue;
    }
    const table: Record<string, unknown> = {};
    for (const [key, rule] of Object.entries(rules)) {
      const translatedKey =
        direction === "wire"
          ? key === "acessar"
            ? "access"
            : key === "conversar"
              ? "chat"
              : key
          : key === "access"
            ? "acessar"
            : key === "chat"
              ? "conversar"
              : key;
      table[translatedKey] =
        typeof rule === "string"
          ? direction === "wire"
            ? rule === "permitir"
              ? "allow"
              : rule === "negar"
                ? "deny"
                : rule
            : rule === "allow"
              ? "permitir"
              : rule === "deny"
                ? "negar"
                : rule
          : rule;
    }
    out[name] = table;
  }
  return out;
}

function permissionTarget(value: string, direction: Direction): string {
  if (direction === "wire")
    return value.startsWith("cargo:")
      ? `role:${value.slice(6)}`
      : value.startsWith("conta:")
        ? `account:${value.slice(6)}`
        : value;
  return value.startsWith("role:")
    ? `cargo:${value.slice(5)}`
    : value.startsWith("account:")
      ? `conta:${value.slice(8)}`
      : value;
}

function permissionKey(value: string, direction: Direction): string {
  if (direction === "wire")
    return value === "acessar" ? "access" : value === "conversar" ? "chat" : value;
  return value === "access" ? "acessar" : value === "chat" ? "conversar" : value;
}

function permissionValue(value: unknown, direction: Direction): unknown {
  if (typeof value !== "string") return value;
  if (direction === "wire")
    return value === "permitir" ? "allow" : value === "negar" ? "deny" : value;
  return value === "allow" ? "permitir" : value === "deny" ? "negar" : value;
}

function permissionMessage(
  value: Record<string, unknown>,
  direction: Direction,
): Record<string, unknown> {
  const out = { ...value };
  if (typeof value.target === "string")
    out.target = permissionTarget(value.target, direction);
  if (typeof value.key === "string") out.key = permissionKey(value.key, direction);
  if (value.value !== undefined) out.value = permissionValue(value.value, direction);
  return out;
}

function layoutTranslation(
  value: unknown,
  direction: Direction,
): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const layout = value as Record<string, unknown>;
  if (direction === "wire") {
    const groups = Array.isArray(layout.grupos) ? layout.grupos : [];
    return {
      groups: groups.map((group) => {
        const item = group as Record<string, unknown>;
        return {
          id: item.id,
          groupName: item.nome,
          rooms: item.salas ?? [],
          ...(item.permissoes !== undefined
            ? { permissions: permissionTable(item.permissoes, direction) }
            : {}),
        };
      }),
      loose: layout.soltas ?? [],
    };
  }
  const groups = Array.isArray(layout.groups) ? layout.groups : [];
  return {
    grupos: groups.map((group) => {
      const item = group as Record<string, unknown>;
      return {
        id: item.id,
        nome: item.groupName,
        salas: item.rooms ?? [],
        ...(item.permissions !== undefined
          ? { permissoes: permissionTable(item.permissions, direction) }
          : {}),
      };
    }),
    soltas: layout.loose ?? [],
  };
}

function room(value: Record<string, unknown>, direction: Direction): Record<string, unknown> {
  const out = base(value, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL) as Record<string, unknown>;
  const name = direction === "wire" ? value.name : value.roomName;
  if (name !== undefined) {
    if (direction === "wire") {
      out.roomName = name;
      delete out.name;
    } else {
      out.name = name;
      delete out.roomName;
    }
  }
  // The room object already uses `icon` and `description` in English internally;
  // the generic map would turn them into `icone`/`descricao`.
  if (value.icon !== undefined) out.icon = value.icon;
  if (value.description !== undefined) out.description = value.description;
  if (direction === "internal" && Array.isArray(value.participants))
    out.participants = value.participants.map((item) => person(item as Record<string, unknown>, direction));
  if (direction === "wire" && Array.isArray(value.participants))
    out.participants = value.participants.map((item) => person(item as Record<string, unknown>, direction));
  if (value.permissions !== undefined || value.permissoes !== undefined) {
    out[direction === "wire" ? "permissions" : "permissoes"] = permissionTable(
      direction === "wire" ? value.permissoes : value.permissions,
      direction,
    );
  }
  return out;
}

function person(value: Record<string, unknown>, direction: Direction): Record<string, unknown> {
  const out = base(value, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL) as Record<string, unknown>;
  const name = direction === "wire" ? value.name ?? value.nome ?? value.userName : value.userName;
  if (name !== undefined) {
    out[direction === "wire" ? "userName" : "name"] = name;
    if (direction === "internal") out.userName = name;
    delete out[direction === "wire" ? "name" : "userName"];
    delete out[direction === "wire" ? "nome" : "userName"];
    if (direction === "wire") delete out.userName;
  }
  const display = direction === "wire" ? value.displayName : value.displayName;
  if (display !== undefined) {
    out[direction === "wire" ? "displayName" : "displayName"] = display;
    delete out[direction === "wire" ? "displayName" : "displayName"];
  }
  const roles = direction === "wire" ? value.roles : value.roles;
  if (Array.isArray(roles)) {
    out[direction === "wire" ? "roles" : "roles"] = roles.map((item) =>
      role(item as Record<string, unknown>, direction),
    );
    delete out[direction === "wire" ? "roles" : "roles"];
  }
  return out;
}

function command(value: Record<string, unknown>, direction: Direction): Record<string, unknown> {
  const out = base(value, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL) as Record<string, unknown>;
  if (value.nome !== undefined || value.commandName !== undefined) {
    out[direction === "wire" ? "commandName" : "nome"] = direction === "wire" ? value.nome : value.commandName;
    delete out[direction === "wire" ? "nome" : "commandName"];
  }
  return out;
}

function role(value: Record<string, unknown>, direction: Direction): Record<string, unknown> {
  const out = base(value, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL) as Record<string, unknown>;
  if (direction === "wire") {
    if (value.nome !== undefined) { out.roleName = value.nome; delete out.nome; }
  } else if (value.roleName !== undefined) {
    out.nome = value.roleName; delete out.roleName;
  }
  return out;
}

function effect(value: Record<string, unknown>, direction: Direction): Record<string, unknown> {
  const out = base(value, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL) as Record<string, unknown>;
  if (direction === "wire") {
    if (value.nome !== undefined) { out.effectName = value.nome; delete out.nome; }
    if (value.texto !== undefined) { out.effectText = value.texto; delete out.texto; }
  } else {
    if (value.effectName !== undefined) { out.nome = value.effectName; delete out.effectName; }
    if (value.effectText !== undefined) { out.texto = value.effectText; delete out.effectText; }
  }
  return out;
}

function chatMessage(value: Record<string, unknown>, direction: Direction): Record<string, unknown> {
  const out = base(value, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL) as Record<string, unknown>;
  const text = direction === "wire" ? value.texto : value.messageText;
  if (text !== undefined) {
    out[direction === "wire" ? "messageText" : "texto"] = text;
    delete out[direction === "wire" ? "texto" : "messageText"];
  }
  if (value.arquivo && typeof value.arquivo === "object") {
    const file = value.arquivo as Record<string, unknown>;
    out.attachment = base(file, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL);
    if (direction === "wire" && file.nome !== undefined) { (out.attachment as Record<string, unknown>).fileName = file.nome; delete (out.attachment as Record<string, unknown>).nome; }
    if (direction === "internal" && file.fileName !== undefined) { (out.attachment as Record<string, unknown>).nome = file.fileName; delete (out.attachment as Record<string, unknown>).fileName; }
  }
  return out;
}

const ENGLISH_TYPES = new Set([
  "auth-config",
  "auth",
  "authenticated",
  "session-expired",
  "google:challenge",
  "logged-out",
  "account:profile",
  "account:error",
  "resume-failed",
  "resumed",
  "incompatible",
  "authenticate",
  "renew",
  "moderation:user",
  "moderation:state",
  "moderation:result",
]);

const ENGLISH_ROOMS = new Set([
  "rooms",
  "room-created",
  "room:opened",
  "room:joined",
  "password-required",
  "access-denied",
  "access-removed",
  "room-deleted",
  "room:permissions",
  "room:group:permissions",
  "room:permission",
  "room:group:permission",
  "room:groups",
  "room:groups:save",
  "room:error",
  "room:people",
  "room:commands",
  "server:people",
  "bot:action",
  "bot:action:result",
  "room:network:state",
  "room:network:credentials",
  "room:network:set",
  "room:network:join",
  "room:network:status",
  "room:inherit",
  "room:delete",
  "room:open",
  "join-room",
  "create-room",
  "leave-room",
  "move:member",
  "member:moved",
  "presence",
  "status",
  "peer-joined",
  "peer-updated",
  "peer-left",
  "shake",
  "signal",
  "ice-config",
  "ping",
  "pong",
  "error",
  "session",
  "eco",
]);

function translateMessage(value: Record<string, unknown>, direction: Direction): Record<string, unknown> {
  const type = String(value.type);
  // These messages already speak the English contract end-to-end.
  if (ENGLISH_TYPES.has(type) || type.startsWith("chat:") || type.startsWith("effect:") || type.startsWith("role:") || type.startsWith("member:")) return { ...value };
  if (ENGLISH_ROOMS.has(type)) {
    if (type === "room:permissions" || type === "room:group:permissions") {
      const out = { ...value };
      if (value.permissions !== undefined)
        out.permissions = permissionTable(value.permissions, direction);
      if (value.group && typeof value.group === "object") {
        const group = value.group as Record<string, unknown>;
        out.group =
          group.permissions !== undefined
            ? {
                ...group,
                permissions: permissionTable(group.permissions, direction),
              }
            : group;
      }
      return out;
    }
    if (type === "room:permission" || type === "room:group:permission")
      return permissionMessage(value, direction);
    if ((type === "room:groups" || type === "room:groups:save") && value.layout !== undefined)
      return { ...value, layout: layoutTranslation(value.layout, direction) };
    return { ...value };
  }
  // WebRTC signaling and ICE configuration are opaque: `description`,
  // `candidate`, `username` and `credential` are browser objects/protocol
  // fields. Translating `credential` to `credencial` made the client drop every
  // TURN server and fall back to STUN.
  if (type === "signal" || type === "ice-config") return { ...value };
  const out = base(value, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL) as Record<string, unknown>;

  if (type === "guest") {
    out[direction === "wire" ? "guestName" : "name"] = direction === "wire" ? value.name : value.guestName;
    delete out[direction === "wire" ? "name" : "guestName"];
  }
  if (type === "cliente") {
    out[direction === "wire" ? "protocol" : "protocolo"] = direction === "wire" ? value.protocolo : value.protocol;
    out[direction === "wire" ? "version" : "versao"] = direction === "wire" ? value.versao : value.version;
    delete out[direction === "wire" ? "protocolo" : "protocol"];
    delete out[direction === "wire" ? "versao" : "version"];
  }
  if (type === "rooms" && Array.isArray(value.rooms)) {
    out.rooms = value.rooms.map((item) => room(item as Record<string, unknown>, direction));
  }
  if (type === "room-created" || type === "room:opened" || type === "room-open" || type === "room:opened") {
    const name = direction === "wire" ? value.name : value.roomName;
    if (name !== undefined) {
      out[direction === "wire" ? "roomName" : "name"] = name;
      delete out[direction === "wire" ? "name" : "roomName"];
    }
  }
  if (type === "room-joined" && value.room && typeof value.room === "object") {
    out.room = room(value.room as Record<string, unknown>, direction);
    if (Array.isArray(value.peers)) out.peers = value.peers.map((peer) => person(peer as Record<string, unknown>, direction));
  }
  if (type === "conta:perfil" || type === "account:profile") {
    if (value.perfil && typeof value.perfil === "object") out.profile = person(value.perfil as Record<string, unknown>, direction);
    if (value.profile && typeof value.profile === "object") out[direction === "wire" ? "profile" : "perfil"] = person(value.profile as Record<string, unknown>, direction);
  }
  if (type === "authenticated") {
    out[direction === "wire" ? "userName" : "name"] = direction === "wire" ? value.name : value.userName;
    delete out[direction === "wire" ? "name" : "userName"];
    if (value.perfil && typeof value.perfil === "object") out.profile = person(value.perfil as Record<string, unknown>, direction);
    if (value.profile && typeof value.profile === "object") out[direction === "wire" ? "profile" : "perfil"] = person(value.profile as Record<string, unknown>, direction);
  }
  if (type === "admitido" || type === "auth" || type === "authenticated") {
    if (value.perfil && typeof value.perfil === "object") out.profile = person(value.perfil as Record<string, unknown>, direction);
    if (value.profile && typeof value.profile === "object") out[direction === "wire" ? "profile" : "perfil"] = person(value.profile as Record<string, unknown>, direction);
  }
  if (type === "resumed" || type === "resumed") {
    const name = direction === "wire" ? value.name : value.userName;
    if (name !== undefined) {
      out[direction === "wire" ? "userName" : "name"] = name;
      delete out[direction === "wire" ? "name" : "userName"];
    }
    if (value.room && typeof value.room === "object") out.room = room(value.room as Record<string, unknown>, direction);
    if (value.perfil && typeof value.perfil === "object") out.profile = person(value.perfil as Record<string, unknown>, direction);
    if (value.profile && typeof value.profile === "object") out[direction === "wire" ? "profile" : "perfil"] = person(value.profile as Record<string, unknown>, direction);
  }
  if (type === "chat:mensagem" || type === "chat:message") {
    if (value.sala !== undefined) out.room = value.sala;
    if (value.mensagem && typeof value.mensagem === "object") out.message = chatMessage(value.mensagem as Record<string, unknown>, direction);
    if (value.message && typeof value.message === "object") out[direction === "wire" ? "message" : "mensagem"] = chatMessage(value.message as Record<string, unknown>, direction);
  }
  if (type === "chat:enviar" || type === "chat:send") {
    const text = direction === "wire" ? value.texto : value.messageText;
    if (text !== undefined) {
      out[direction === "wire" ? "messageText" : "texto"] = text;
      delete out[direction === "wire" ? "texto" : "messageText"];
    }
  }
  if (type === "chat:historico" || type === "chat:history") {
    if (value.antesDe !== undefined) out.before = value.antesDe;
    if (Array.isArray(value.mensagens)) out.messages = value.mensagens.map((item) => chatMessage(item as Record<string, unknown>, direction));
    if (Array.isArray(value.messages)) out[direction === "wire" ? "messages" : "mensagens"] = value.messages.map((item) => chatMessage(item as Record<string, unknown>, direction));
  }
  if (type === "room:commands" || type === "room:commands") {
    if (Array.isArray(value.bots)) {
      out.bots = value.bots.map((bot) => {
        const mapped = person(bot as Record<string, unknown>, direction);
        const list = (bot as Record<string, unknown>).comandos ?? (bot as Record<string, unknown>).commands;
        if (Array.isArray(list)) mapped.commands = list.map((item) => command(item as Record<string, unknown>, direction));
        return mapped;
      });
    }
  }
  if (type === "role:lista" || type === "role:listed") {
    if (Array.isArray(value.roles)) out.roles = value.roles.map((item) => base(item, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL));
    if (Array.isArray(value.roles)) out[direction === "wire" ? "roles" : "roles"] = value.roles.map((item) => base(item, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL));
  }
  if (type === "membro:lista" || type === "member:listed") {
    if (Array.isArray(value.membros)) out.members = value.membros.map((item) => person(item as Record<string, unknown>, direction));
    if (Array.isArray(value.members)) out[direction === "wire" ? "members" : "membros"] = value.members.map((item) => person(item as Record<string, unknown>, direction));
  }
  if (type === "efeito:lista" || type === "effect:listed") {
    if (Array.isArray(value.efeitos)) out.effects = value.efeitos.map((item) => effect(item as Record<string, unknown>, direction));
    if (Array.isArray(value.effects)) out[direction === "wire" ? "effects" : "efeitos"] = value.effects.map((item) => effect(item as Record<string, unknown>, direction));
  }
  if (type === "vertice") {
    out[direction === "wire" ? "protocol" : "protocolo"] = direction === "wire" ? value.protocolo : value.protocol;
    out[direction === "wire" ? "version" : "versao"] = direction === "wire" ? value.versao : value.version;
  }
  if (type === "incompatible" || type === "incompativel") {
    out.message = value.message;
    out[direction === "wire" ? "protocol" : "protocolo"] = direction === "wire" ? value.protocolo : value.protocol;
    out[direction === "wire" ? "version" : "versao"] = direction === "wire" ? value.versao : value.version;
  }
  if (type === "peer-joined" || type === "peer-updated") {
    if (value.peer && typeof value.peer === "object") out.peer = person(value.peer as Record<string, unknown>, direction);
  }
  if (type === "room:people" || type === "room:people") {
    if (Array.isArray(value.pessoas)) out.people = value.pessoas.map((item) => person(item as Record<string, unknown>, direction));
    if (Array.isArray(value.people)) out[direction === "wire" ? "people" : "pessoas"] = value.people.map((item) => person(item as Record<string, unknown>, direction));
    const err = direction === "wire" ? value.erro : value.error;
    if (err !== undefined) out[direction === "wire" ? "error" : "erro"] = err;
  }
  if (type === "role:lista" || type === "role:listed") {
    const list = direction === "wire" ? value.roles : value.roles;
    if (Array.isArray(list)) out[direction === "wire" ? "roles" : "roles"] = list.map((item) => role(item as Record<string, unknown>, direction));
  }
  if (type === "role:criado" || type === "role:atualizado" || type === "role:created" || type === "role:updated") {
    const item = direction === "wire" ? value.role : value.role;
    if (item && typeof item === "object")
      out[direction === "wire" ? "role" : "role"] = role(item as Record<string, unknown>, direction);
  }
  if (type === "role:removido" || type === "role:removed") out.id = value.id;
  if (type === "membro:atualizado" || type === "member:updated") {
    const item = direction === "wire" ? value.membro : value.member;
    if (item && typeof item === "object")
      out[direction === "wire" ? "member" : "membro"] = person(item as Record<string, unknown>, direction);
  }
  if (type === "membro:lista" || type === "member:listed") {
    const list = direction === "wire" ? value.membros : value.members;
    if (Array.isArray(list)) out[direction === "wire" ? "members" : "membros"] = list.map((item) => person(item as Record<string, unknown>, direction));
  }
  if (type === "efeito:lista" || type === "effect:listed") {
    const list = direction === "wire" ? value.efeitos : value.effects;
    if (Array.isArray(list)) out[direction === "wire" ? "effects" : "efeitos"] = list.map((item) => effect(item as Record<string, unknown>, direction));
  }
  if (type === "chat:fixacao" || type === "chat:pinned" || type === "chat:excluida" || type === "chat:deleted") {
    const msg = direction === "wire" ? value.mensagem : value.message;
    if (msg && typeof msg === "object") out[direction === "wire" ? "message" : "mensagem"] = chatMessage(msg as Record<string, unknown>, direction);
  }
  if (type === "error" || type === "auth-error" || type === "room:error" || type === "room:error") {
    out.message = value.message;
  }
  if (type === "retomada-falhou" || type === "resume-failed") {
    // no fields
  }
  return out;
}

/** Internal message → English wire. */
export function toWire(message: ClientMessage | ServerMessage): WireClientMessage {
  const type = String((message as { type?: unknown }).type ?? "");
  const out = translateMessage(message as Record<string, unknown>, "wire");
  if (!ENGLISH_TYPES.has(type) && !type.startsWith("chat:") && !type.startsWith("effect:") && !type.startsWith("role:") && !type.startsWith("member:")) out.type = TYPE_TO_WIRE[type] ?? type;
  return out;
}

/** English wire → internal message (older PT servers pass through). */
export function fromWire<T extends ServerMessage>(value: unknown): T {
  if (!value || typeof value !== "object") return value as T;
  const type = String((value as { type?: unknown }).type ?? "");
  const out = translateMessage(value as Record<string, unknown>, "internal");
  if (!ENGLISH_TYPES.has(type) && !type.startsWith("chat:") && !type.startsWith("effect:") && !type.startsWith("role:") && !type.startsWith("member:")) out.type = TYPE_TO_INTERNAL[type] ?? type;
  return out as T;
}
