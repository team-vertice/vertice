// English bot contract. The server keeps internal Portuguese names around the
// gateway; this module is the single output boundary that turns them into the
// English fields the SDK and bot authors use.
const TO_ENGLISH = {
  mensagem: "message",
  mensagens: "messages",
  erro: "error",
  codigo: "code",
  sala: "room",
  texto: "text",
  nome: "name",
  usuario: "username",
  exibicao: "displayName",
  autor: "author",
  autorId: "authorId",
  autorBot: "authorIsBot",
  autorVoz: "authorVoice",
  tipo: "kind",
  criadaEm: "createdAt",
  fixadaEm: "pinnedAt",
  fixadaPor: "pinnedBy",
  fixados: "pinned",
  temMais: "hasMore",
  arquivo: "attachment",
  previa: "preview",
  titulo: "title",
  descricao: "description",
  imagem: "image",
  tamanho: "size",
  canais: "channels",
  canaisTexto: "textChannels",
  canaisVoz: "voiceChannels",
  voz: "voice",
  escutar: "listen",
  falar: "speak",
  prefixo: "prefix",
  contrato: "contract",
  versao: "version",
  limites: "limits",
  mensagensPorMinuto: "messagesPerMinute",
  identifyPorMinuto: "identifyPerMinute",
  sessaoSegundos: "sessionSeconds",
  sessao: "session",
  expiraEm: "expiresAt",
  transmitindo: "streaming",
  para: "to",
  numero: "number",
  Icone: "icon",
  comandos: "commands",
  botoes: "buttons",
  ouvindo: "listening",
  eu: "self",
  de: "from",
  motivo: "reason",
};

const VALUES = {
  texto: "text",
  arquivo: "file",
  voz: "voice",
  pedido: "requested",
  acesso: "access",
};

const ENUM_KEYS = new Set(["kind", "tipo", "motivo", "reason"]);

function toEnglish(value) {
  if (Array.isArray(value)) return value.map(toEnglish);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    // Canonical chat fields that the bot contract spells differently.
    const translatedKey =
      TO_ENGLISH[key] ?? (key === "messageText" ? "text" : key === "fileName" ? "name" : key);
    const translated = toEnglish(item);
    out[translatedKey] =
      ENUM_KEYS.has(key) && typeof translated === "string"
        ? (VALUES[translated] ?? translated)
        : translated;
  }
  return out;
}

export { toEnglish };

const TO_INTERNAL = Object.fromEntries(
  Object.entries(TO_ENGLISH).map(([internal, english]) => [english, internal]),
);

const ACTION_TO_INTERNAL = {
  message: "mensagem",
  buttons: "botoes",
  commands: "comandos",
  "voice.join": "voz.entrar",
  "voice.leave": "voz.sair",
  "voice.presence": "voz.presenca",
  "voice.signal": "voice.signal",
};

function normalizeValue(value) {
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) out[key] = normalizeValue(item);
  for (const [english, internal] of Object.entries(TO_INTERNAL)) {
    if (out[english] !== undefined && out[internal] === undefined) {
      out[internal] = out[english];
    }
  }
  if (out.channel !== undefined && out.code === undefined) out.code = out.channel;
  if (out.code !== undefined && out.channel === undefined) out.channel = out.code;
  return out;
}

export function normalizeAction(data) {
  if (!data || typeof data !== "object") return data;
  const out = normalizeValue(data);
  const action = data.kind ?? data.type ?? data.tipo;
  if (typeof action === "string" && ACTION_TO_INTERNAL[action]) {
    out.tipo = ACTION_TO_INTERNAL[action];
  }
  return out;
}

/** @deprecated use toEnglish */
export const withEnglishAliases = toEnglish;
