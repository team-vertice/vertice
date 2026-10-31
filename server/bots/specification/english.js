// The published documents use the English contract names. The old Portuguese
// names stay as deprecated properties/actions so a reader of the docs can still
// map them to what older bots send.
const SCHEMA_NAMES = {
  Mensagem: "Message",
  ComandoAnunciado: "AnnouncedCommand",
  BotaoDeBot: "BotButton",
  AcaoDeBotao: "ButtonAction",
  ServidorIce: "IceServer",
  SinalDeVoz: "VoiceSignal",
  BotPublico: "PublicBot",
  CodigoDeSala: "RoomCode",
  Descoberta: "Discovery",
  Erro: "Error",
  Historico: "History",
  SessaoAberta: "OpenSession",
  Anexo: "Attachment",
  CanalDeTexto: "TextChannel",
  CanalDeVoz: "VoiceChannel",
  IdentidadeDoBot: "BotIdentity",
  Limites: "Limits",
  Previa: "Preview",
};

const PROPERTY_NAMES = {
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
  motivo: "reason",
  de: "from",
  eu: "selfId",
  ouvindo: "listening",
  comandos: "commands",
  botoes: "buttons",
};

const ACTION_NAMES = {
  mensagem: "message",
  botoes: "buttons",
  comandos: "commands",
  "voz.entrar": "voice.join",
  "voz.sair": "voice.leave",
  "voz.presenca": "voice.presence",
};

const renameSchema = (name) => SCHEMA_NAMES[name] ?? name;

function renameRefs(text) {
  let out = text;
  for (const [oldName, newName] of Object.entries(SCHEMA_NAMES)) {
    out = out.replaceAll(`#/components/schemas/${oldName}`, `#/components/schemas/${newName}`);
  }
  return out;
}

function translate(value) {
  if (Array.isArray(value)) return value.map(translate);
  if (!value || typeof value !== "object") return value;

  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = translate(item);
  }

  if (typeof out.$ref === "string") out.$ref = renameRefs(out.$ref);

  // Schema properties: English canonical + deprecated Portuguese alias.
  if (out.properties && typeof out.properties === "object" && !Array.isArray(out.properties)) {
    const properties = {};
    for (const [key, schema] of Object.entries(out.properties)) {
      const english = PROPERTY_NAMES[key] ?? key;
      properties[english] = schema;
      if (english !== key) {
        properties[key] = { ...schema, deprecated: true };
      }
    }
    out.properties = properties;
    if (Array.isArray(out.required)) {
      out.required = [...new Set(out.required.map((name) => PROPERTY_NAMES[name] ?? name))];
    }
  }

  // Action values are canonical in English; the old value stays documented.
  if (typeof out["x-tipo"] === "string" && ACTION_NAMES[out["x-tipo"]]) {
    out["x-alias"] = out["x-tipo"];
    out["x-tipo"] = ACTION_NAMES[out["x-tipo"]];
  }
  if (typeof out.const === "string" && ACTION_NAMES[out.const]) {
    out.const = ACTION_NAMES[out.const];
  }
  if (Array.isArray(out.enum)) {
    out.enum = out.enum.map((item) =>
      typeof item === "string" && ACTION_NAMES[item] ? ACTION_NAMES[item] : item,
    );
  }

  return out;
}

/**
 * Returns a document with English names, keeping the old Portuguese names as
 * deprecated aliases.
 */
export function toEnglishContract(document) {
  const translated = translate(document);
  if (translated.components?.schemas) {
    const schemas = {};
    for (const [name, schema] of Object.entries(translated.components.schemas)) {
      schemas[renameSchema(name)] = schema;
      if (renameSchema(name) !== name) schemas[name] = { ...schema, deprecated: true };
    }
    translated.components.schemas = schemas;
  }
  return translated;
}
