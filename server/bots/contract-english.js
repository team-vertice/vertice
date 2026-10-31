// English names for the bot contract, with the old Portuguese names kept as
// aliases. The server accepts either name on input and sends both on output, so
// bots written against the old contract keep working while new bots and the SDK
// use English.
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
  channel: "code",
  text: "texto",
  icon: "Icone",
  description: "descricao",
  commands: "comandos",
  buttons: "botoes",
  actions: "actions",
};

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

/**
 * Accepts an action written with English names and returns the internal shape
 * (Portuguese field names), keeping any alias the caller already sent.
 */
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
  // The SDK names the room field `channel` in voice actions, while the
  // gateway reads `code` everywhere. Accept both, in both directions.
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

function cloneWithAliases(value, seen) {
  if (Array.isArray(value)) {
    return value.map((item) => cloneWithAliases(item, seen));
  }
  if (!value || typeof value !== "object") return value;
  if (seen.has(value)) return value;
  seen.add(value);
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = cloneWithAliases(item, seen);
  }
  for (const [internal, english] of Object.entries(TO_ENGLISH)) {
    if (out[internal] !== undefined && out[english] === undefined) {
      out[english] = cloneWithAliases(out[internal], seen);
    }
  }
  return out;
}

/**
 * Adds the English names next to the Portuguese ones on any server payload.
 */
export function withEnglishAliases(value) {
  return cloneWithAliases(value, new Set());
}
