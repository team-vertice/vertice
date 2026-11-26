// English wire → internal names. Context-specific English names keep the
// ambiguous cases apart: guestName, roomName, userName, messageText.
const TYPE = {
  resume: "retomar",
  renew: "renovar",
  authenticate: "autenticar",
  "account:profile": "conta:perfil",
  "account:error": "conta:erro",
  "account:display": "conta:exibicao",
  "account:username": "conta:usuario",
  "account:language": "conta:idioma",
  "role:list": "cargo:listar",
  "role:listed": "cargo:lista",
  "role:create": "cargo:criar",
  "role:edit": "cargo:editar",
  "role:remove": "cargo:remover",
  "role:reorder": "cargo:reordenar",
  "member:list": "membro:listar",
  "member:listed": "membro:lista",
  "member:roles": "membro:cargos",
  "member:assign": "membro:atribuir",
  "member:remove": "membro:retirar",
  "effect:list": "efeito:listar",
  "effect:listed": "efeito:lista",
  "effect:play": "efeito:tocar",
  "effect:remove": "efeito:remover",
  "room:permissions": "sala:permissoes",
  "room:permission": "sala:permissao",
  "room:group:permissions": "sala:grupo:permissoes",
  "room:group:permission": "sala:grupo:permissao",
  "room:groups": "sala:grupos",
  "room:groups:save": "sala:grupos:salvar",
  "room:delete": "sala:apagar",
  "room:open": "sala:abrir",
  "room:opened": "sala-aberta",
  "room:people": "sala:pessoas",
  "server:people": "pessoas:servidor",
  "room:commands": "sala:comandos",
  "room:inherit": "sala:herdar",
  "room:network:set": "sala:rede:definir",
  "room:network:join": "sala:rede:entrar",
  "room:network:status": "sala:rede:conexao",
  "room:network:state": "sala:rede:estado",
  "room:network:credentials": "sala:rede:credenciais",
  "move:member": "mover-membro",
  "member:moved": "membro-movido",
  "moderation:user": "moderacao:usuario",
  "moderation:state": "moderacao:estado",
  "moderation:result": "moderacao:resultado",
  "bot:action": "bot:acao",
  "chat:send": "chat:enviar",
  "chat:pin": "chat:fixar",
  "chat:delete": "chat:apagar",
  "chat:history": "chat:historico",
  "chat:peek": "chat:espiar",
  "chat:stop-peeking": "chat:parar-de-espiar",
};

const BASE = {
  kind: "tipo",
  room: "sala",
  to: "para",
  moved: "movido",
  rooms: "salas",
  canChat: "podeConversar",
  canAttach: "podeAnexar",
  canReadHistory: "podeLer",
  canSpeak: "podeFalar",
  canCamera: "podeCamera",
  canShareScreen: "podeTela",
  canUseEffects: "podeEfeitos",
  canDeleteMessages: "podeApagar",
  canPin: "podeFixar",
  canManageNetwork: "podeGerenciarRede",
  manage: "gerenciar",
  accountId: "contaId",
  owner: "dono",
  guest: "visitante",
  permissions: "permissoes",
  inheritsGroup: "herdaGrupo",
  group: "grupo",
  groups: "grupos",
  loose: "soltas",
  catalog: "catalogo",
  key: "chave",
  label: "rotulo",
  description: "descricao",
  people: "pessoas",
  error: "erro",
  errorCode: "codigo",
  reason: "motivo",
  wrongAttempt: "tentativaErrada",
  mode: "modo",
  registration: "registro",
  minPassword: "senhaMinima",
  guests: "convidados",
  accessExpiryMs: "expiracaoAcessoMs",
  refreshExpiryMs: "expiracaoRefreshMs",
  guestExpiryMs: "expiracaoConvidadoMs",
  usernameChangeDays: "trocaDeUsuarioDias",
  access: "acesso",
  expiresAt: "expiraEm",
  refreshExpiresAt: "refreshExpiraEm",
  profile: "perfil",
  challenge: "desafio",
  credential: "credencial",
  language: "idioma",
  target: "alvo",
  value: "valor",
  inherit: "herdar",
  enabled: "ativo",
  capacity: "capacidade",
  connected: "conectados",
  author: "autor",
  authorId: "autorId",
  authorIsBot: "autorBot",
  authorVoice: "autorVoz",
  message: "mensagem",
  createdAt: "criadaEm",
  pinnedAt: "fixadaEm",
  pinnedBy: "fixadaPor",
  pinned: "fixados",
  deletedAt: "excluidaEm",
  before: "antesDe",
  preview: "previa",
  hasMore: "temMais",
  attachment: "arquivo",
  size: "tamanho",
  title: "titulo",
  image: "imagem",
  color: "cor",
  icon: "icone",
  position: "posicao",
  system: "sistema",
  roles: "cargos",
  myMaxRole: "meuCargoMaximo",
  role: "cargo",
  roleId: "cargoId",
  member: "membro",
  members: "membros",
  buttons: "botoes",
  prefix: "prefixo",
  hasPassword: "comSenha",
  usernameChange: "troca",
};

const VALUE = { voice: "voz", text: "texto", file: "arquivo", server: "servidor", open: "aberto", closed: "fechado", expired: "expirada", revoked: "revogada", reuse: "reuso", allow: "permitir", deny: "negar", online: "disponivel", away: "ausente", busy: "ocupado", invisible: "invisivel" };
const ENUM = new Set(["tipo", "kind", "modo", "mode", "registro", "registration", "motivo", "reason", "status"]);

function base(value) {
  if (Array.isArray(value)) return value.map(base);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    const translated = BASE[key] ?? key;
    const child = base(item);
    out[translated] =
      ENUM.has(translated) && typeof child === "string" && Object.prototype.hasOwnProperty.call(VALUE, child)
        ? VALUE[child]
        : child;
  }
  return out;
}

function permissions(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const out = {};
  for (const [target, rules] of Object.entries(value)) {
    const name = target.startsWith("role:") ? `cargo:${target.slice(5)}` : target.startsWith("account:") ? `conta:${target.slice(8)}` : target;
    if (!rules || typeof rules !== "object" || Array.isArray(rules)) { out[name] = rules; continue; }
    const table = {};
    for (const [key, rule] of Object.entries(rules)) {
      const k = key === "access" ? "acessar" : key === "chat" ? "conversar" : key;
      table[k] = typeof rule === "string" && VALUE[rule] ? VALUE[rule] : rule;
    }
    out[name] = table;
  }
  return out;
}

/** Internal Portuguese permission table → English wire. */
function permissionsEn(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const out = {};
  for (const [target, rules] of Object.entries(value)) {
    const name = target.startsWith("cargo:")
      ? `role:${target.slice(6)}`
      : target.startsWith("conta:")
        ? `account:${target.slice(6)}`
        : target;
    if (!rules || typeof rules !== "object" || Array.isArray(rules)) {
      out[name] = rules;
      continue;
    }
    const table = {};
    for (const [key, rule] of Object.entries(rules)) {
      const k = key === "acessar" ? "access" : key === "conversar" ? "chat" : key;
      table[k] =
        rule === "permitir" ? "allow" : rule === "negar" ? "deny" : rule;
    }
    out[name] = table;
  }
  return out;
}

const permissionKeyEn = (key) =>
  key === "acessar" ? "access" : key === "conversar" ? "chat" : key;
const permissionValueEn = (value) =>
  value === "permitir" ? "allow" : value === "negar" ? "deny" : value;

/** English wire → internal names. A Portuguese message passes through. */
export function fromEnglish(message) {
  if (!message || typeof message !== "object") return message;
  const type = String(message.type ?? "");
  // WebRTC signaling is opaque; do not translate `description`/`candidate`.
  if (type === "signal") return { ...message };
  const out = base(message);
  if (TYPE[type]) out.type = TYPE[type];

  if (type === "cliente" && message.protocol !== undefined) {
    out.protocolo = message.protocol;
    out.versao = message.version;
    delete out.protocol;
    delete out.version;
  }
  if (type === "guest" && message.guestName !== undefined) {
    out.name = message.guestName;
    delete out.guestName;
  }
  if (type === "chat:send" && message.messageText !== undefined) {
    out.texto = message.messageText;
    delete out.messageText;
    if (message.room) out.sala = message.room;
  }
  if ((type === "room:open" || type === "room:created" || type === "create-room") && message.roomName !== undefined) {
    if (message.roomName !== undefined) out.name = message.roomName;
    delete out.roomName;
  }
  if (type === "room:permissions" || type === "room:group:permissions") {
    if (message.permissions !== undefined) out.permissoes = permissions(message.permissions);
    if (message.groupId !== undefined) {
      out.grupoId = message.groupId;
      delete out.groupId;
    }
  }
  if (type === "room:permission" || type === "room:group:permission") {
    if (message.groupId !== undefined) {
      out.grupoId = message.groupId;
      delete out.groupId;
    }
    if (message.target !== undefined) {
      out.alvo = message.target.startsWith("role:")
        ? `cargo:${message.target.slice(5)}`
        : message.target.startsWith("account:")
          ? `conta:${message.target.slice(8)}`
          : message.target;
      delete out.target;
    }
    if (message.key !== undefined) {
      out.chave = message.key === "access" ? "acessar" : message.key === "chat" ? "conversar" : message.key;
      delete out.key;
    }
    if (message.value !== undefined) {
      out.valor = message.value === "allow" ? "permitir" : message.value === "deny" ? "negar" : message.value;
      delete out.value;
    }
  }
  if (type === "room:groups:save" && message.layout && typeof message.layout === "object") {
    const layout = message.layout;
    out.layout = base(layout);
    if (Array.isArray(layout.groups)) {
      out.layout.grupos = layout.groups.map((group) => ({
        ...base(group),
        ...(group.groupName !== undefined ? { nome: group.groupName } : {}),
        ...(Array.isArray(group.rooms) ? { salas: group.rooms } : {}),
        ...(group.permissions !== undefined ? { permissoes: permissions(group.permissions) } : {}),
      }));
    }
    if (Array.isArray(layout.loose)) out.layout.soltas = layout.loose;
    delete out.layout.groups;
    delete out.layout.loose;
  }
  if (type === "moderation:user") {
    const action = { ban: "banir", mute: "mutar", deafen: "ensurdecer" }[message.action] ?? message.action;
    out.acao = action;
    if (message.target && typeof message.target === "object") {
      out.alvo = base(message.target);
      if (message.target.name !== undefined) out.alvo.nome = message.target.name;
      delete out.alvo.name;
    }
    if (message.targetType !== undefined) out.alvoTipo = message.targetType;
    if (message.value !== undefined) out.valor = message.value;
    if (message.reason !== undefined) out.motivo = message.reason;
    delete out.action;
    delete out.target;
    delete out.targetType;
    delete out.value;
    delete out.reason;
  }
  if (type === "account:display" && message.displayName !== undefined) {
    out.exibicao = message.displayName;
    delete out.displayName;
  }
  if (type === "account:username" && (message.userName !== undefined || message.password !== undefined)) {
    out.usuario = message.userName;
    out.senha = message.password;
    delete out.userName;
    delete out.password;
  }
  if (type.startsWith("role:") && message.name !== undefined) {
    out.nome = message.name;
    delete out.name;
  }
  if (type.startsWith("effect:") && (message.effectName !== undefined || message.effectText !== undefined)) {
    if (message.effectName !== undefined) out.nome = message.effectName;
    if (message.effectText !== undefined) out.texto = message.effectText;
    delete out.effectName;
    delete out.effectText;
  }
  if (type === "create-room") {
    if (message.roomName !== undefined) out.name = message.roomName;
    delete out.roomName;
    // createRoom reads the English `kind` (`voice`/`text`).
    if (message.kind !== undefined) out.kind = message.kind;
    delete out.tipo;
  }
  return out;
}

// ---- server → client: internal names to the English wire ------------------

const BASE_EN = Object.fromEntries(Object.entries(BASE).map(([english, internal]) => [internal, english]));
const VALUE_EN = Object.fromEntries(Object.entries(VALUE).map(([english, internal]) => [internal, english]));
const ENUM_EN = new Set(["kind", "mode", "registration", "reason", "status"]);

function baseEn(value) {
  if (Array.isArray(value)) return value.map(baseEn);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    const translated = BASE_EN[key] ?? key;
    const child = baseEn(item);
    out[translated] =
      ENUM_EN.has(translated) && typeof child === "string" && Object.prototype.hasOwnProperty.call(VALUE_EN, child)
        ? VALUE_EN[child]
        : child;
  }
  return out;
}

function roomEn(value) {
  const out = baseEn(value);
  if (value.name !== undefined) {
    out.roomName = value.name;
    delete out.name;
  }
  if (value.protegida !== undefined) {
    out.protected = value.protegida;
    delete out.protegida;
  }
  if (value.temporaria !== undefined) {
    out.temporary = value.temporaria;
    delete out.temporaria;
  }
  if (value.icon !== undefined) out.icon = value.icon;
  if (value.description !== undefined) out.description = value.description;
  if (Array.isArray(value.participantes)) out.participants = value.participantes.map(personEn);
  delete out.participantes;
  return out;
}

function personEn(value) {
  const out = baseEn(value);
  // `usuario` is the login (or the guest name); `nome`/`exibicao` are what the
  // screen shows. Keeping them apart is what makes the @ mention and tag bans work.
  const userName = value.usuario ?? value.name;
  if (userName !== undefined) {
    out.userName = userName;
    delete out.usuario;
  }
  const displayName = value.exibicao ?? value.displayName ?? value.name;
  if (displayName !== undefined) out.displayName = displayName;
  delete out.name;
  delete out.exibicao;
  if (Array.isArray(value.cargos)) {
    out.roles = value.cargos.map(roleEn);
    delete out.cargos;
  }
  return out;
}

function chatEn(value) {
  const out = baseEn(value);
  if (value.texto !== undefined) {
    out.messageText = value.texto;
    delete out.texto;
  }
  if (value.arquivo && typeof value.arquivo === "object") {
    out.attachment = baseEn(value.arquivo);
    if (value.arquivo.nome !== undefined) {
      out.attachment.fileName = value.arquivo.nome;
      delete out.attachment.nome;
    }
  }
  return out;
}

function commandEn(value) {
  const out = baseEn(value);
  if (value.nome !== undefined) {
    out.commandName = value.nome;
    delete out.nome;
  }
  return out;
}

function roleEn(value) {
  const out = baseEn(value);
  if (value.nome !== undefined) {
    out.name = value.nome;
    delete out.nome;
  }
  return out;
}

function effectEn(value) {
  const out = baseEn(value);
  if (value.texto !== undefined) {
    out.text = value.texto;
    delete out.texto;
  }
  if (value.criadoEm !== undefined) {
    out.createdAt = value.criadoEm;
    delete out.criadoEm;
  }
  return out;
}

const ENGLISH_TYPES = new Set([
  "vertice", "rooms", "auth-config", "authenticated", "auth", "room-created",
  "room-joined", "retomado", "chat:mensagem", "chat:historico", "chat:fixacao",
  "chat:excluida", "sala:comandos", "sala:pessoas", "cargo:lista", "membro:lista",
  "cargo:criado", "cargo:atualizado", "cargo:removido", "membro:atualizado",
  "efeito:lista", "sala-aberta",
  "efeito:lista", "peer-joined", "peer-updated", "incompativel", "sessao-expirada",
  "senha-necessaria", "acesso-negado", "acesso-removido", "sala-apagada", "error",
  "auth-error", "sala:erro", "bot:acao:resultado", "retomada-falhou", "deslogado",
  "membro-movido", "moderacao:estado", "moderacao:resultado",
  "google:desafio", "conta:perfil", "conta:erro", "signal", "ping", "shake",
  "sala:rede:estado", "sala:rede:credenciais", "sala:grupos",
  "sala:permissoes", "sala:grupo:permissoes", "efeito:novo",
  "efeito:removido", "efeito:tocou",
]);

export function toEnglish(message) {
  if (!message || typeof message !== "object") return message;
  const type = String(message.type ?? "");
  if (type === "signal") return { ...message };
  if (!ENGLISH_TYPES.has(type)) return message;

  if (type === "vertice")
    return { type, protocol: message.protocolo, version: message.versao };
  if (type === "rooms")
    return { ...baseEn(message), rooms: (message.rooms ?? []).map(roomEn) };
  if (type === "auth-config") {
    const out = baseEn(message);
    return out;
  }
  if (type === "authenticated") {
    return {
      ...baseEn(message),
      type,
      userName: message.name,
      profile: message.perfil ? personEn(message.perfil) : undefined,
    };
  }
  if (type === "auth") {
    return { ...baseEn(message), type, profile: message.perfil ? personEn(message.perfil) : undefined };
  }
  if (type === "room-created") {
    return roomEn({ ...message, type });
  }
  if (type === "sala-aberta") {
    const out = { ...baseEn(message), type: "room:opened", roomName: message.name };
    delete out.name;
    return out;
  }
  if (type === "room-joined") {
    return {
      ...baseEn(message),
      type,
      room: roomEn(message.room ?? {}),
      peers: (message.peers ?? []).map(personEn),
    };
  }
  if (type === "retomado") {
    const out = {
      ...baseEn(message),
      type: "resumed",
      userName: message.name,
      room: roomEn(message.room ?? {}),
      peers: (message.peers ?? []).map(personEn),
      profile: message.perfil ? personEn(message.perfil) : undefined,
    };
    delete out.name;
    return out;
  }
  if (type === "chat:mensagem") {
    return {
      ...baseEn(message),
      type: "chat:message",
      room: message.sala,
      message: chatEn(message.mensagem ?? {}),
      idLocal: message.idLocal,
    };
  }
  if (type === "chat:historico") {
    return {
      ...baseEn(message),
      type: "chat:history",
      room: message.sala,
      before: message.antesDe,
      messages: (message.mensagens ?? []).map(chatEn),
      pinned: (message.fixados ?? []).map(chatEn),
      hasMore: message.temMais,
    };
  }
  if (type === "chat:mencao") {
    return {
      type: "chat:mention",
      id: message.id,
      from: message.de,
      room: baseEn(message.sala),
      messageText: message.texto,
    };
  }
  if (type === "chat:fixacao")
    return { ...baseEn(message), type: "chat:pinned", message: chatEn(message.mensagem ?? {}) };
  if (type === "chat:excluida")
    return { ...baseEn(message), type: "chat:deleted", message: chatEn(message.mensagem ?? {}) };
  if (type === "sala:comandos") {
    return {
      ...baseEn(message),
      type: "room:commands",
      bots: (message.bots ?? []).map((bot) => {
        const out = personEn(bot);
        delete out.comandos;
        return {
          ...out,
          commands: (bot.comandos ?? []).map(commandEn),
        };
      }),
    };
  }
  if (type === "sala:pessoas") {
    return {
      ...baseEn(message),
      type: "room:people",
      people: (message.pessoas ?? []).map(personEn),
      error: message.erro,
    };
  }
  if (type === "cargo:lista")
    return { ...baseEn(message), type: "role:listed", roles: (message.cargos ?? []).map(roleEn), myMaxRole: message.meuCargoMaximo };
  if (type === "cargo:criado" || type === "cargo:atualizado")
    return {
      ...baseEn(message),
      type: type === "cargo:criado" ? "role:created" : "role:updated",
      role: roleEn(message.cargo ?? {}),
    };
  if (type === "cargo:removido")
    return { ...baseEn(message), type: "role:removed", id: message.id };
  if (type === "membro:atualizado")
    return { ...baseEn(message), type: "member:updated", member: personEn(message.membro ?? {}) };
  if (type === "membro:lista")
    return { ...baseEn(message), type: "member:listed", members: (message.membros ?? []).map(personEn) };
  if (type === "efeito:lista") {
    const out = { ...baseEn(message), type: "effect:listed", effects: (message.efeitos ?? []).map(effectEn) };
    delete out.efeitos;
    return out;
  }
  if (type === "efeito:novo")
    return { type: "effect:new", effect: effectEn(message.efeito ?? {}) };
  if (type === "efeito:removido")
    return { type: "effect:removed", id: message.id };
  if (type === "efeito:tocou")
    return { type: "effect:played", from: message.from, id: message.id, icon: message.icone, text: message.texto };
  if (type === "peer-joined" || type === "peer-updated")
    return { ...baseEn(message), type, peer: personEn(message.peer ?? {}) };
  if (type === "incompativel")
    return { ...baseEn(message), type: "incompatible", message: message.message, protocol: message.protocolo, version: message.versao };
  if (type === "sessao-expirada")
    return { ...baseEn(message), type: "session-expired", reason: message.motivo };
  if (type === "senha-necessaria")
    return { ...baseEn(message), type: "password-required", wrongAttempt: message.tentativaErrada, text: message.texto };
  if (type === "acesso-negado" || type === "acesso-removido")
    return { ...baseEn(message), type: type === "acesso-negado" ? "access-denied" : "access-removed", message: message.message };
  if (type === "sala-apagada")
    return { ...baseEn(message), type: "room-deleted", message: message.message };
  if (type === "bot:acao:resultado")
    return { ...baseEn(message), type: "bot:action:result", room: message.sala, error: message.erro };
  if (type === "retomada-falhou") return { type: "resume-failed" };
  if (type === "deslogado") return { type: "logged-out" };
  if (type === "google:desafio") return { type: "google:challenge", challenge: message.desafio };
  if (type === "conta:perfil") return { type: "account:profile", profile: personEn(message.perfil ?? {}) };
  if (type === "conta:erro")
    return { type: "account:error", message: message.message, errorCode: message.codigo, origin: message.origem };
  if (type === "sala:grupos") {
    const layout = message.layout;
    const out = {
      ...baseEn(message),
      type: "room:groups",
      canEdit: Boolean(message.podeEditar),
      layout: layout
        ? {
            groups: (layout.grupos ?? []).map((group) => ({
              id: group.id,
              groupName: group.nome,
              rooms: group.salas ?? [],
              ...(group.permissoes !== undefined
                ? { permissions: permissionsEn(group.permissoes) }
                : {}),
            })),
            loose: layout.soltas ?? [],
          }
        : null,
    };
    delete out.podeEditar;
    return out;
  }
  if (type === "sala:permissoes") {
    const out = {
      ...baseEn(message),
      type: "room:permissions",
      permanent: message.permanente,
      permissions: permissionsEn(message.permissoes ?? {}),
      inheritsGroup: message.herdaGrupo,
      group: message.grupo
        ? {
            id: message.grupo.id,
            name: message.grupo.nome,
            permissions: permissionsEn(message.grupo.permissoes ?? {}),
          }
        : null,
      catalog: (message.catalogo ?? []).map((item) => ({
        key: item.chave,
        label: item.rotulo,
        description: item.descricao,
        category: item.categoria,
      })),
      roles: (message.cargos ?? []).map(roleEn),
      members: (message.membros ?? []).map(personEn),
    };
    delete out.permanente;
    delete out.herdaGrupo;
    return out;
  }
  if (type === "sala:grupo:permissoes") {
    const out = {
      ...baseEn(message),
      type: "room:group:permissions",
      groupId: message.grupoId,
      name: message.nome,
      permissions: permissionsEn(message.permissoes ?? {}),
      catalog: (message.catalogo ?? []).map((item) => ({
        key: item.chave,
        label: item.rotulo,
        description: item.descricao,
        category: item.categoria,
      })),
      roles: (message.cargos ?? []).map(roleEn),
      members: (message.membros ?? []).map(personEn),
    };
    delete out.grupoId;
    delete out.nome;
    return out;
  }
  if (type === "membro-movido") {
    const out = { ...baseEn(message), type: "member:moved", name: message.nome };
    delete out.nome;
    return out;
  }
  if (type === "sala:erro") {
    const out = {
      ...baseEn(message),
      type: "room:error",
      text: message.texto,
      network: message.rede,
    };
    delete out.texto;
    delete out.rede;
    return out;
  }
  if (type === "moderacao:estado")
    return {
      type: "moderation:state",
      muted: Boolean(message.mudo),
      deafened: Boolean(message.surdo),
    };
  if (type === "moderacao:resultado") {
    const action = { banir: "ban", mutar: "mute", ensurdecer: "deafen" }[message.acao] ?? message.acao;
    return {
      type: "moderation:result",
      action,
      ok: Boolean(message.ok),
      ...(message.alvo !== undefined ? { target: message.alvo } : {}),
      ...(message.alvoTipo !== undefined ? { targetType: message.alvoTipo } : {}),
      ...(message.valor !== undefined ? { value: message.valor } : {}),
      ...(message.erro !== undefined ? { error: message.erro } : {}),
      ...(message.removidas !== undefined ? { removed: message.removidas } : {}),
      ...(message.efeitos !== undefined ? { effects: message.efeitos } : {}),
    };
  }
  if (type === "sala:rede:estado")
    return { ...baseEn(message), type: "room:network:state" };
  if (type === "sala:rede:credenciais")
    return { ...baseEn(message), type: "room:network:credentials" };
  if (type === "error" || type === "auth-error" || type === "sala:erro")
    return { ...baseEn(message), type };
  return baseEn(message);
}
