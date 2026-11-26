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
  "conta:exibicao": "account:display",
  "conta:usuario": "account:username",
  "conta:idioma": "account:language",
  "cargo:lista": "role:listed",
  "cargo:criado": "role:created",
  "cargo:atualizado": "role:updated",
  "cargo:removido": "role:removed",
  "cargo:listar": "role:list",
  "cargo:criar": "role:create",
  "cargo:editar": "role:edit",
  "cargo:remover": "role:remove",
  "cargo:reordenar": "role:reorder",
  "membro:lista": "member:listed",
  "membro:atualizado": "member:updated",
  "membro:listar": "member:list",
  "membro:cargos": "member:roles",
  "membro:atribuir": "member:assign",
  "membro:retirar": "member:remove",
  "efeito:lista": "effect:listed",
  "efeito:novo": "effect:new",
  "efeito:removido": "effect:removed",
  "efeito:tocou": "effect:played",
  "efeito:listar": "effect:list",
  "efeito:tocar": "effect:play",
  "efeito:remover": "effect:remove",
  "sala:permissoes": "room:permissions",
  "sala:permissao": "room:permission",
  "sala:grupo:permissoes": "room:group:permissions",
  "sala:grupo:permissao": "room:group:permission",
  "sala:grupos": "room:groups",
  "sala:grupos:salvar": "room:groups:save",
  "sala:deleteMessage": "room:delete",
  "sala:abrir": "room:open",
  "sala:pessoas": "room:people",
  "pessoas:servidor": "server:people",
  "sala:comandos": "room:commands",
  "sala:erro": "room:error",
  "sala:herdar": "room:inherit",
  "sala:rede:definir": "room:network:set",
  "sala:rede:entrar": "room:network:join",
  "sala:rede:conexao": "room:network:status",
  "sala:rede:estado": "room:network:state",
  "sala:rede:credenciais": "room:network:credentials",
  "mover-membro": "move:member",
  "member-movido": "member:moved",
  "moderacao:usuario": "moderation:user",
  "moderacao:estado": "moderation:state",
  "moderacao:resultado": "moderation:result",
  "room-aberta": "room:opened",
  "room-apagada": "room-deleted",
  "senha-necessaria": "password-required",
  "acesso-negado": "access-denied",
  "acesso-removido": "access-removed",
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
  protegida: "protected",
  temporaria: "temporary",
  podeConversar: "canChat",
  podeAnexar: "canAttach",
  podeLer: "canReadHistory",
  podeFalar: "canSpeak",
  podeCamera: "canCamera",
  podeTela: "canShareScreen",
  podeEfeitos: "canUseEffects",
  gerenciar: "manage",
  contaId: "accountId",
  dono: "owner",
  visitante: "guest",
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
  cargos: "roles",
  meuCargoMaximo: "myMaxRole",
  membro: "member",
  membros: "members",
  efeito: "effect",
  efeitos: "effects",
  cargo: "role",
  usuario: "userName",
  senha: "password",
  exibicao: "displayName",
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
        typeof rule === "string" && Object.prototype.hasOwnProperty.call(direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL, rule)
          ? (direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL)[rule]
          : rule;
    }
    out[name] = table;
  }
  return out;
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
    out.participantes = value.participants.map((item) => person(item as Record<string, unknown>, direction));
  if (direction === "wire" && Array.isArray(value.participantes))
    out.participants = value.participantes.map((item) => person(item as Record<string, unknown>, direction));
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
  const name = direction === "wire" ? value.name ?? value.nome ?? value.usuario : value.userName;
  if (name !== undefined) {
    out[direction === "wire" ? "userName" : "name"] = name;
    if (direction === "internal") out.usuario = name;
    delete out[direction === "wire" ? "name" : "userName"];
    delete out[direction === "wire" ? "nome" : "userName"];
    if (direction === "wire") delete out.usuario;
  }
  const display = direction === "wire" ? value.exibicao : value.displayName;
  if (display !== undefined) {
    out[direction === "wire" ? "displayName" : "exibicao"] = display;
    delete out[direction === "wire" ? "exibicao" : "displayName"];
  }
  const roles = direction === "wire" ? value.cargos : value.roles;
  if (Array.isArray(roles)) {
    out[direction === "wire" ? "roles" : "cargos"] = roles.map((item) =>
      role(item as Record<string, unknown>, direction),
    );
    delete out[direction === "wire" ? "cargos" : "roles"];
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
]);

function translateMessage(value: Record<string, unknown>, direction: Direction): Record<string, unknown> {
  const type = String(value.type);
  // These messages already speak the English contract end-to-end.
  if (ENGLISH_TYPES.has(type) || type.startsWith("chat:") || type.startsWith("effect:") || type.startsWith("role:") || type.startsWith("member:")) return { ...value };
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
  if (type === "room-created" || type === "room-aberta" || type === "room-open" || type === "room:opened") {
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
  if (type === "resumed" || type === "retomado") {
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
  if (type === "sala:comandos" || type === "room:commands") {
    if (Array.isArray(value.bots)) {
      out.bots = value.bots.map((bot) => {
        const mapped = person(bot as Record<string, unknown>, direction);
        const list = (bot as Record<string, unknown>).comandos ?? (bot as Record<string, unknown>).commands;
        if (Array.isArray(list)) mapped.commands = list.map((item) => command(item as Record<string, unknown>, direction));
        return mapped;
      });
    }
  }
  if (type === "cargo:lista" || type === "role:listed") {
    if (Array.isArray(value.cargos)) out.roles = value.cargos.map((item) => base(item, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL));
    if (Array.isArray(value.roles)) out[direction === "wire" ? "roles" : "cargos"] = value.roles.map((item) => base(item, direction === "wire" ? BASE_TO_WIRE : BASE_TO_INTERNAL, direction === "wire" ? VALUE_TO_WIRE : VALUE_TO_INTERNAL));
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
  if (type === "sala:pessoas" || type === "room:people") {
    if (Array.isArray(value.pessoas)) out.people = value.pessoas.map((item) => person(item as Record<string, unknown>, direction));
    if (Array.isArray(value.people)) out[direction === "wire" ? "people" : "pessoas"] = value.people.map((item) => person(item as Record<string, unknown>, direction));
    const err = direction === "wire" ? value.erro : value.error;
    if (err !== undefined) out[direction === "wire" ? "error" : "erro"] = err;
  }
  if (type === "cargo:lista" || type === "role:listed") {
    const list = direction === "wire" ? value.cargos : value.roles;
    if (Array.isArray(list)) out[direction === "wire" ? "roles" : "cargos"] = list.map((item) => role(item as Record<string, unknown>, direction));
  }
  if (type === "cargo:criado" || type === "cargo:atualizado" || type === "role:created" || type === "role:updated") {
    const item = direction === "wire" ? value.cargo : value.role;
    if (item && typeof item === "object")
      out[direction === "wire" ? "role" : "cargo"] = role(item as Record<string, unknown>, direction);
  }
  if (type === "cargo:removido" || type === "role:removed") out.id = value.id;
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
  if (type === "error" || type === "auth-error" || type === "sala:erro" || type === "room:error") {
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
