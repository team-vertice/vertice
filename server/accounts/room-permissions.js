// Permissions per room, Discord style: the room starts open, and roles and accounts may gain
// exceptions. Pure module — it does not know database, socket or HTTP, which is what the rule
// tests exercise.
//
// Precedence, from weakest to strongest:
//
// 1. room standard (open: can)
// 2. exception of @all
//   3. the person's roles — "allow" from one role beats "deny" from another
// 4. exception of the account itself, which comes last
//
// Owner and Administrator ignore everything: a room exception does not lock out whoever
// manages it outside the server itself.
//
// A guest has no account or roles, so only the @all line reaches them — exactly the rule
// "guests only enter where @all allows".
import { TARGET_ALL } from "../../shared/roles.js";

export { TARGET_ALL };

/**
 * The catalog is grouped so the same screen can serve text rooms, voice rooms and groups.
 * `categoria` says where the key makes sense; every key is still valid in any room (a voice
 * room also has chat), and group exceptions accept the whole list.
 */
export const ROOM_PERMISSIONS = [
  {
    chave: "acessar",
    rotulo: "Ver e entrar",
    descricao: "Ver a sala na lista, entrar nela e abrir o chat.",
    categoria: "geral",
  },
  {
    chave: "gerenciar_sala",
    rotulo: "Gerenciar sala",
    descricao: "Mudar nome, apagar a sala e organizar os grupos da barra lateral.",
    categoria: "geral",
    padrao: "negar",
  },
  {
    chave: "gerenciar_permissoes",
    rotulo: "Gerenciar permissões",
    descricao: "Abrir esta tela e mudar quem pode o quê nesta sala.",
    categoria: "geral",
    padrao: "negar",
  },
  {
    chave: "ler_historico",
    rotulo: "Ler histórico",
    descricao: "Ver as mensagens antigas e o chat da sala.",
    categoria: "texto",
  },
  {
    chave: "conversar",
    rotulo: "Enviar mensagens",
    descricao: "Escrever mensagens de texto no chat.",
    categoria: "texto",
  },
  {
    chave: "anexar_arquivos",
    rotulo: "Anexar arquivos",
    descricao: "Enviar imagens, vídeos, áudios e outros arquivos.",
    categoria: "texto",
  },
  {
    chave: "incorporar_links",
    rotulo: "Pré-visualizar links",
    descricao: "Gerar a prévia dos links colados no chat.",
    categoria: "texto",
  },
  {
    chave: "mencionar_todos",
    rotulo: "Mencionar @todos",
    descricao: "Notificar todo mundo que vê a sala com @todos.",
    categoria: "texto",
  },
  {
    chave: "usar_bots",
    rotulo: "Usar bots",
    descricao: "Apertar os botões e usar os comandos dos bots da sala.",
    categoria: "texto",
  },
  {
    chave: "fixar_mensagens",
    rotulo: "Fixar mensagens",
    descricao: "Fixar e desafixar mensagens de qualquer pessoa.",
    categoria: "texto",
    padrao: "negar",
  },
  {
    chave: "apagar_mensagens",
    rotulo: "Apagar mensagens",
    descricao: "Apagar mensagens enviadas por outras pessoas.",
    categoria: "texto",
    padrao: "negar",
  },
  {
    chave: "conectar",
    rotulo: "Conectar à chamada",
    descricao: "Entrar na chamada de voz da sala.",
    categoria: "voz",
  },
  {
    chave: "falar",
    rotulo: "Falar",
    descricao: "Transmitir o microfone para a chamada.",
    categoria: "voz",
  },
  {
    chave: "ligar_camera",
    rotulo: "Ligar câmera",
    descricao: "Transmitir a câmera na chamada.",
    categoria: "voz",
  },
  {
    chave: "compartilhar_tela",
    rotulo: "Compartilhar tela",
    descricao: "Transmitir a tela ou uma janela na chamada.",
    categoria: "voz",
  },
  {
    chave: "usar_efeitos",
    rotulo: "Tocar efeitos",
    descricao: "Tocar os efeitos sonoros na sala.",
    categoria: "voz",
  },
  {
    chave: "usar_apps",
    rotulo: "Usar aplicativos",
    descricao: "Iniciar e entrar nos aplicativos visuais da sala.",
    categoria: "voz",
  },
  {
    chave: "usar_rede",
    rotulo: "Usar LAN virtual",
    descricao: "Entrar na VPN/LAN virtual da sala pelo app desktop.",
    categoria: "voz",
  },
  {
    chave: "gerenciar_rede",
    rotulo: "Gerenciar LAN virtual",
    descricao: "Ativar, desativar e mudar o limite da VPN da sala.",
    categoria: "voz",
    padrao: "negar",
  },
];

export const ROOM_KEYS = ROOM_PERMISSIONS.map((item) => item.chave);

/** Open by default, except the keys that grant management or moderation. */
const ROOM_DEFAULTS = Object.fromEntries(
  ROOM_PERMISSIONS.map((item) => [item.chave, item.padrao !== "negar"]),
);

/**
 * Absent = inherits. There is no third value: it avoids an impossible state.
 */
export const PERMISSION_VALUES = ["permitir", "negar"];

export const roleTarget = (id) => `cargo:${id}`;
export const accountTarget = (id) => `conta:${id}`;

/**
 * "allow" | "deny" | null (inherit); anything else is "inherited".
 */
export function readValue(raw) {
  return PERMISSION_VALUES.includes(raw) ? raw : null;
}

/**
 * Acceptable target: @all, role:<id> or account:<id>.
 */
export function validTarget(raw) {
  const target = String(raw ?? "");
  if (target === TARGET_ALL) return true;
  return /^cargo:[A-Za-z0-9_-]{1,64}$/.test(target) || /^conta:[A-Za-z0-9_-]{1,64}$/.test(target);
}

/**
 * Leave only what makes sense: known targets, catalog keys and values
 * allow/deny. Exception without any key disappears instead of turning `{}` in the database
 * room memory.
 */
export function cleanRoomPermissions(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const clean = {};
  for (const [target, valueList] of Object.entries(raw)) {
    if (!validTarget(target)) continue;
    if (!valueList || typeof valueList !== "object" || Array.isArray(valueList)) continue;
    const exceptions = {};
    for (const key of ROOM_KEYS) {
      const value = readValue(valueList[key]);
      if (value) exceptions[key] = value;
    }
    if (Object.keys(exceptions).length > 0) clean[target] = exceptions;
  }
  return clean;
}

export function targetValue(permissions, target, key) {
  return readValue(permissions?.[target]?.[key]);
}

/**
 * Resolves a room permission for a profile. `perfil` is the same object as
 * the server stores it at `socket.conta`; without a profile, no one enters.
 */
export function canInRoom(profile, permissions, key) {
  if (!profile || !ROOM_KEYS.includes(key)) return false;
  // Neither does the bot: whoever decides what it achieves is its token (the list of panel
  // channels), not the room exception. It’s the same freedom as the Owner — without this,
  // every room with `@all: negar` would need a line `conta:<idDoBot>` just for the bot to
  // work.
  if (profile.bot) return true;
  // Owner and Administrator are not locked due to room exception.
  if (profile.dono) return true;
  if ((profile.permissoes ?? []).includes("administrador")) return true;

  // Room open by default for normal actions; management/moderation keys start closed and
  // need an explicit exception (or a global role) to open.
  let allowed = ROOM_DEFAULTS[key] ?? true;

  const fromAll = targetValue(permissions, TARGET_ALL, key);
  if (fromAll) allowed = fromAll === "permitir";

  // Among roles, "allow" beats "deny": two roles, one releases and the other closes, and the
  // person continues to be able to — this is what leaves the room free for a role even with
  // @all closed.
  let anyAllowed = false;
  let anyDenied = false;
  for (const role of profile.cargos ?? []) {
    const value = targetValue(permissions, roleTarget(role.id), key);
    if (value === "permitir") anyAllowed = true;
    else if (value === "negar") anyDenied = true;
  }
  if (anyAllowed) allowed = true;
  else if (anyDenied) allowed = false;

  // The exception of the account itself is the last word.
  if (profile.id) {
    const fromAccount = targetValue(permissions, accountTarget(profile.id), key);
    if (fromAccount) allowed = fromAccount === "permitir";
  }

  return allowed;
}

/**
 * What the interface needs to design the room: each key already resolved.
 */
export function resolvedPermissions(profile, permissions) {
  return Object.fromEntries(
    ROOM_KEYS.map((key) => [key, canInRoom(profile, permissions, key)]),
  );
}
