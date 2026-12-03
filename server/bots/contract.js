// Pure bot rules: what is a permitted channel, what intents exist, how
// a bot becomes a profile and how a token is generated/saved. No database and no HTTP —
// that's what rule tests exercise.
import { createHash, randomBytes } from "node:crypto";
import { MAX_DISPLAY_NAME, USERNAME_PATTERN } from "../../shared/identity.js";

export { MAX_DISPLAY_NAME };

/**
 * Contract and gateway version (SDK checks both on discovery).
 */
export const CONTRACT = "2026-11";
export const GATEWAY_VERSION = 1;

export const INTENTS = ["MESSAGES", "MEMBERS", "ROOMS", "PRESENCE"];
export const DEFAULT_INTENTS = ["MESSAGES", "ROOMS"];

export const MAX_PREFIX = 4;
export const MAX_COMMANDS = 25;
export const MAX_DESCRIPTION = 80;
export const MAX_CHANNELS = 20;
export const MAX_BUTTONS = 24;
export const MAX_TEXT_ACTIONS = 6;
/**
 * `[abrir]` in button text: each becomes an inline button.
 */
export const MAX_BRANDS = 3;
export const MAX_BUTTON_TEXT = 5000;
export const MAX_BUTTON_LABEL = 24;
export const MAX_SVG = 2048;
export const MAX_STYLES = 240;
/**
 * Channel wildcard: releases all channels of that type (including new ones).
 */
export const WILDCARD = "*";
export const MAX_NAME = 40;
export const MAX_USERNAME = 20;

/**
 * Limits that appear in `GET /api/bots/gateway` and are applied on the server.
 */
export const LIMITS = {
  mensagensPorMinuto: 30,
  identifyPorMinuto: 1,
  sessaoSegundos: 900,
};

// The same format the server uses for room code: 3 to 8 capital letters,
// numbers, hyphen or underscore.
const CODE = /^[A-Z0-9_-]{3,8}$/;

/**
 * Standard room code, or `null` if it doesn't work.
 */
export function cleanCode(raw) {
  const code = String(raw ?? "").trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

/**
 * "Music" → "music"; accents and spaces become what `@` accepts.
 */
export function usernameOf(raw) {
  const base = String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, "")
    .slice(0, MAX_USERNAME);
  return USERNAME_PATTERN.test(base) ? base : null;
}

const cleanText = (raw, max) =>
  String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);

/**
 * Long text, like the one in the bot popup: line breaks are part of the
 * content, then they stay (the rest of the control goes), and at most two
 * in a row — no one wanted three blank lines.
 */
const cleanLongText = (raw, max) =>
  String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);

export const cleanName = (raw) => cleanText(raw, MAX_NAME);
export const cleanDisplayName = (raw) => cleanText(raw, MAX_DISPLAY_NAME);

/**
 * Command prefix. `""`/`null` turns off the filter (the bot receives everything that
 * can hear); anything else is the beginning of the message, no space.
 */
export function cleanPrefix(raw) {
  const prefix = String(raw ?? "")
    .replace(/\s+/g, "")
    .slice(0, MAX_PREFIX);
  return prefix || null;
}

/**
 * `*` or a valid room code.
 */
const codeOrWildcard = (raw) => {
  const text = String(raw ?? "").trim();
  return text === WILDCARD ? WILDCARD : cleanCode(text);
};

/**
 * A configuration text channel: own listening, speaking and prefix.
 * `code: "*"` is the wildcard: it applies to all text channels, including those that
 * do not yet exist.
 */
export function textChannel(raw) {
  const code = codeOrWildcard(raw?.code);
  if (!code) return null;
  return {
    code,
    escutar: raw?.escutar !== false,
    falar: raw?.falar !== false,
    prefix: cleanPrefix(raw?.prefixo ?? raw?.prefix),
  };
}

export function textChannels(raw) {
  const seen = new Set();
  const channels = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const channel = textChannel(typeof item === "string" ? { code: item } : item);
    if (!channel || seen.has(channel.code)) continue;
    seen.add(channel.code);
    channels.push(channel);
    if (channels.length >= MAX_CHANNELS) break;
  }
  return channels;
}

/**
 * Allowed voice channels: only the code (or the wildcard `*`), without listening/speaking.
 */
export function voiceChannels(raw) {
  const seen = new Set();
  const channels = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const rawCode = typeof item === "string" ? item : item?.code;
    const code =
      String(rawCode ?? "").trim() === WILDCARD
        ? WILDCARD
        : cleanCode(rawCode);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    channels.push(code);
    if (channels.length >= MAX_CHANNELS) break;
  }
  return channels;
}

export function cleanIntents(raw) {
  const requests = Array.isArray(raw) ? raw : [];
  const cleanValues = INTENTS.filter((intent) => requests.includes(intent));
  return cleanValues.length ? cleanValues : [...DEFAULT_INTENTS];
}

/**
 * The text channel that applies to this room: the explicit beats the wild card. It's the
 * which carries `escutar`, `falar` and the channel prefix.
 */
export function botChannel(bot, code) {
  const target = cleanCode(code);
  if (!target) return null;
  const list = bot?.canaisTexto ?? [];
  return (
    list.find((channel) => channel.code === target) ??
    list.find((channel) => channel.code === WILDCARD) ??
    null
  );
}

/**
 * The bot's text channel, when it is allowed to listen.
 */
export function channelToListen(bot, code) {
  const channel = botChannel(bot, code);
  return channel?.escutar ? channel : null;
}

export function channelToSpeak(bot, code) {
  const channel = botChannel(bot, code);
  return channel?.falar ? channel : null;
}

/**
 * Did the bot release **all** text channels?
 */
export const hasTextWildcard = (bot) =>
  (bot?.canaisTexto ?? []).some((channel) => channel.code === WILDCARD);

/**
 * Did the bot release **all** voice channels?
 */
export const hasVoiceWildcard = (bot) =>
  (bot?.canaisVoz ?? []).includes(WILDCARD);

export const canJoinVoice = (bot, code) => {
  const target = cleanCode(code);
  if (!target) return false;
  const list = bot?.canaisVoz ?? [];
  return list.includes(target) || list.includes(WILDCARD);
};

export const hasIntent = (bot, intent) => (bot?.intents ?? []).includes(intent);

/**
 * `@nome` as a whole word, without case differentiation — the same rule as
 * client and notice mentioning people (`mencionaNoTexto` in server.js).
 * The bot has two possible names: login (`@musica`) and display
 * (`@Música`).
 */
export function mentionsName(text, name) {
  if (!text || !name) return false;
  // Without an accent on both sides: `@Música` finds `musica`, and vice versa.
  const target = withoutAccent(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w@])@${target}(?![\\w.-])`, "i").test(withoutAccent(text));
}

const withoutAccent = (value) =>
  String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/**
 * Commands that the bot announces for the customer's autocomplete. Just the label: who
 * executes is the bot program, here this is advertising.
 */
export function cleanCommands(raw) {
  const seen = new Set();
  const commands = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const name = String(item?.nome ?? item?.commandName ?? "")
      .trim()
      .toLowerCase()
      .replace(/^[!/]/, "");
    if (!/^[a-z0-9_-]{1,24}$/.test(name) || seen.has(name)) continue;
    seen.add(name);
    const description = cleanText(
      item?.descricao ?? item?.description ?? "",
      MAX_DESCRIPTION,
    );
    commands.push(description ? { nome: name, descricao: description } : { nome: name });
    if (commands.length >= MAX_COMMANDS) break;
  }
  return commands;
}

/**
 * Style properties that a bot button can bring (the ones that make sense).
 */
export const BUTTON_STYLES = [
  "background",
  "backgroundColor",
  "color",
  "border",
  "borderColor",
  "borderRadius",
  "fontSize",
  "fontWeight",
  "padding",
  "gap",
  "minWidth",
  "opacity",
];

/**
 * `border-radius` (CSS) and `borderRadius` (object) are the same key.
 */
const camelCase = (key) => key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

/**
 * Acceptable style value: no `url()`, no `expression`, no `javascript:`.
 */
const styleValue = (raw) => {
  const value = cleanText(raw, 60);
  if (!value) return null;
  if (/url\s*\(|expression|javascript:|@import|[<>]/i.test(value)) return null;
  if (!/^[#a-zA-Z0-9 .,%()\-_/]+$/.test(value)) return null;
  return value;
};

/**
 * Styles for a button: `{ background: "#111" }` or `"background:#111;color:#fff"`.
 * The string is split into pairs and goes through the same allowlist — the client builds the
 * final object, so no raw CSS reaches the DOM.
 */
export function cleanButtonStyles(raw) {
  const pairs = [];
  if (typeof raw === "string") {
    for (const chunk of raw.slice(0, MAX_STYLES).split(";")) {
      const cut = chunk.indexOf(":");
      if (cut < 1) continue;
      const key = camelCase(chunk.slice(0, cut).trim());
      const value = styleValue(chunk.slice(cut + 1));
      if (value && BUTTON_STYLES.includes(key)) pairs.push([key, value]);
    }
    return pairs.length ? Object.fromEntries(pairs) : null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  for (const [key, rawValue] of Object.entries(raw)) {
    if (!BUTTON_STYLES.includes(key)) continue;
    const value = styleValue(rawValue);
    if (value) pairs.push([key, value]);
  }
  return pairs.length ? Object.fromEntries(pairs) : null;
}

/** Icon SVG: a short string without script/event/external href. */
const validIcon = (raw) => {
  const svg = String(raw ?? "").trim();
  if (!svg.startsWith("<svg") || svg.length > MAX_SVG) return null;
  if (/<script|<foreignObject|<iframe|on[a-z]+\s*=|href\s*=\s*["']?(?!#)|xlink:href\s*=\s*["']?(?!#)/i.test(svg))
    return null;
  return svg;
};

/** Key of a marker in the text (`[abrir]`): what the `actions` table indexes. */
/**
 * Normalized marker key: no case, no accents and no extra spaces. Whoever
 * writes the text and whoever builds `actions` do not need to agree on any of that —
 * `[Abrir Música]`, `[abrir musica]` and `[ ABRIR MÚSICA ]` are the same key.
 */
const normalizeKey = (raw) =>
  String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** Acceptable key: letters (with accents), numbers, space, `_`, `.` and `-`. */
const BRAND_KEY = /^[\p{L}\p{N} _.-]{1,24}$/u;

/** A button action: what the click triggers and how it draws itself. */
function cleanButtonAction(raw) {
  const action = String(raw?.action ?? "")
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9_.-]{1,32}$/.test(action)) return null;
  const icon = validIcon(raw?.Icone ?? raw?.icone ?? raw?.icon);
  const label = cleanText(
    raw?.actionText ?? raw?.rotulo ?? "",
    MAX_BUTTON_LABEL,
  );
  // In the popup the action must show something: icon, label, or both.
  if (!icon && !label) return null;
  const button = { action: action };
  if (icon) button.Icone = icon;
  if (label) button.actionText = label;
  const styles = cleanButtonStyles(raw?.styles ?? raw?.styles);
  if (styles) button.styles = styles;
  return button;
}

/** `actions` table of the text item: short key → action. */
function cleanTextActions(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const table = {};
  let total = 0;
  for (const [rawKey, rawValue] of Object.entries(raw)) {
    if (total >= MAX_TEXT_ACTIONS) break;
    const key = normalizeKey(rawKey);
    if (!BRAND_KEY.test(key)) continue;
    const action = cleanButtonAction(rawValue);
    if (!action) continue;
    table[key] = action;
    total += 1;
  }
  return table;
}

/** Keys in the text that actually have an action (in the order they appear). */
function textKeys(text, table) {
  const keys = [];
  for (const found of String(text ?? "").matchAll(/\[([^\]\n]{1,32})\]/g)) {
    const key = normalizeKey(found[1]);
    if (!table[key] || keys.includes(key)) continue;
    keys.push(key);
  }
  return keys;
}

/**
 * Buttons the bot puts on its own card. Two types, in the same array:
 *
 * - **icon**: `{ action, Icone, actionText?, styles? }` — the click triggers the
 * `action` directly;
 * - **text**: `{ texto: "texto [key] mais texto", actions: { key: { action,
 *   Icone?, actionText?, styles? } } }` — the card shows the text and the popup
 *   repeats it, replacing each `[key]` **with the button** for that key.
 *
 * `action` is unique across the entire bot (the click identifies the button by it),
 * so a repeated action — at the top level or inside `actions` — is discarded. An item
 * with nothing left to draw also goes; and text with more valid markers than
 * the cap is rejected entirely (better for the bot to know than to lose half).
 */
export function cleanButtons(raw) {
  const used = new Set();
  const botoes = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (botoes.length >= MAX_BUTTONS) break;

    const text = cleanLongText(item?.texto ?? item?.text ?? "", MAX_BUTTON_TEXT);
    if (text) {
      const table = cleanTextActions(item?.actions ?? item?.acoes);
      // A repeated action **is not** a problem here: the click identifies the action, and
      // two keys with the same action do the same thing. Silently discarding
      // was what turned a text button into text without explanation.
      const keys = textKeys(text, table);
      if (!keys.length || keys.length > MAX_BRANDS) continue;
      const actions = {};
      for (const key of keys) actions[key] = table[key];
      // `Icone`/`label` change what appears **on the card** (the text remains
      // the popup's): icon only, label only, or both.
      const cardIcon = validIcon(item?.Icone ?? item?.icone ?? item?.icon);
      const cardLabel = cleanText(
        item?.label ?? item?.rotulo ?? "",
        MAX_BUTTON_LABEL,
      );
      const textItem = { texto: text, actions };
      if (cardIcon) textItem.Icone = cardIcon;
      if (cardLabel) textItem.label = cardLabel;
      botoes.push(textItem);
      continue;
    }

    // Icon item: it needs the icon (that is what appears on the card).
    const action = cleanButtonAction(item);
    if (!action?.Icone || used.has(action.action)) continue;
    used.add(action.action);
    botoes.push(action);
  }
  return botoes;
}

/** Was the bot called with `@` (login or display name)? */
export function mentionsBot(bot, text) {
  if (!bot || !text) return false;
  return (
    mentionsName(text, bot.usuario) ||
      mentionsName(text, bot.exibicao || bot.usuario)
  );
}

/**
 * The profile the rest of the server uses: it is the same format as `socket.conta`,
 * so `canInRoom`, `podeVerSala` and the `conta:<id>` exceptions work without
 * any special case. A bot is never Owner and has no roles.
 */
export function botProfile(bot) {
  if (!bot) return null;
  return {
    id: bot.id,
    usuario: bot.usuario,
    exibicao: bot.exibicao || bot.usuario,
    avatar: bot.avatar ?? null,
    avatarMime: bot.avatarMime ?? null,
    email: null,
    dono: false,
    convidado: false,
    bot: true,
    cargos: [],
    permissoes: [],
    tv: Number(bot.tv) || 0,
  };
}

/** Name that appears to people: "Música", never the slug. */
export const visibleName = (bot) => bot?.exibicao || bot?.usuario || "bot";

/** New opaque token: only the hash goes to the database. */
export function newToken() {
  return `vtb_${randomBytes(32).toString("base64url")}`;
}

/** Webhook secret (`vtw_…`): only the hash is stored as well. */
export function webhookSecret() {
  return `vtw_${randomBytes(32).toString("base64url")}`;
}

export const tokenHash = (token) =>
  createHash("sha256").update(String(token ?? "")).digest("hex");

/** What comes out through the API: no hash and no webhook secret. */
export function publicBot(bot) {
  if (!bot) return null;
  return {
    id: bot.id,
    nome: bot.nome,
    exibicao: bot.exibicao,
    usuario: bot.usuario,
    avatar: bot.avatar ?? null,
    avatarMime: bot.avatarMime ?? null,
    intents: [...(bot.intents ?? [])],
    canaisTexto: (bot.canaisTexto ?? []).map((channel) => ({ ...channel })),
    canaisVoz: [...(bot.canaisVoz ?? [])],
    prefix: bot.prefix ?? null,
    webhookUrl: bot.webhookUrl ?? null,
    // The secret itself never leaves here after it is created; this is only "exists".
    webhook: Boolean(bot.webhookSegredoHash),
    criadoEm: bot.criadoEm ?? null,
    atualizadoEm: bot.atualizadoEm ?? null,
    ultimoUsoEm: bot.ultimoUsoEm ?? null,
    desativadoEm: bot.desativadoEm ?? null,
  };
}

/**
 * Delivery filter: with a prefix configured on the channel, the bot only receives what
 * starts with it. Without a prefix, it receives everything it can hear.
 */
export function passesPrefix(channel, text) {
  const prefix = channel?.prefix;
  if (!prefix) return true;
  return String(text ?? "").trimStart().startsWith(prefix);
}
