// Schemas shared by both contracts (OpenAPI and AsyncAPI).
//
// They are the description of what `server/bots/` already does — the source of truth continues
// being the code; these objects are what SDK reads to not get out of sync.
// A test (`contract-api.test.js`) compares the two things and breaks when
// someone moves one without moving the other.

const texto = (description, exemplo) => ({
  type: "string",
  ...(description ? { description: description } : {}),
  ...(exemplo !== undefined ? { example: exemplo } : {}),
});

export const codigoDeSala = {
  type: "string",
  pattern: "^[A-Z0-9_-]{3,8}$",
  description: "Room/channel code, like Vértice's `code`.",
  example: "MURAL",
};

export const erro = {
  type: "object",
  required: ["erro"],
  properties: {
    erro: texto("Message ready to display.", "The bot cannot write to MURAL."),
    codigo: {
      type: "string",
      description: "Stable code for the program to decide what to do.",
      enum: [
        "validacao",
        "credencial",
        "permissao",
        "nao-encontrado",
        "conflito",
        "grande",
        "limite",
        "sessao-invalida",
        "sessao-encerrada",
        "estado",
      ],
    },
  },
};

export const canalDeTexto = {
  type: "object",
  required: ["code", "nome", "escutar", "falar", "prefixo"],
  properties: {
    code: texto("Channel code; `*` is the wildcard for all text channels.", "MURAL"),
    nome: texto("Name people see; falls back to the code if the room is gone.", "Mural"),
    escutar: { type: "boolean", description: "The bot receives events from this channel." },
    falar: { type: "boolean", description: "The bot can write to this channel." },
    prefixo: {
      type: ["string", "null"],
      description: "Channel command prefix; `null` = receives everything it listens to.",
      example: "!",
    },
  },
};

export const canalDeVoz = {
  type: "object",
  required: ["code", "nome"],
  properties: {
    code: texto("Voice channel code; `*` is the wildcard.", "PATIO"),
    nome: texto("Name people see.", "Pátio"),
  },
};

export const servidorIce = {
  type: "object",
  required: ["urls"],
  properties: {
    urls: {
      oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
      example: ["stun:stun.l.google.com:19302"],
    },
    username: texto("TURN username, when present."),
    credential: texto("TURN credential, when present."),
  },
};

export const limites = {
  type: "object",
  required: ["mensagensPorMinuto", "identifyPorMinuto", "sessaoSegundos"],
  properties: {
    mensagensPorMinuto: { type: "integer", example: 30 },
    identifyPorMinuto: { type: "integer", example: 1 },
    sessaoSegundos: { type: "integer", example: 900 },
  },
};

export const gateway = {
  type: "object",
  required: ["versao", "url", "heartbeatMs"],
  properties: {
    versao: { type: "integer", example: 1, description: "Gateway protocol version." },
    url: texto("WebSocket address (wss:// or ws://).", "wss://vertice.exemplo/bots/gateway"),
    heartbeatMs: { type: "integer", example: 30000 },
  },
};

export const descoberta = {
  type: "object",
  required: ["contrato", "bot", "gateway", "canais", "intents", "iceServers", "limites"],
  properties: {
    contrato: texto("Contract version (changes only on a breaking change).", "2026-10"),
    bot: { $ref: "#/components/schemas/IdentidadeDoBot" },
    gateway: { $ref: "#/components/schemas/Gateway" },
    canais: {
      type: "object",
      required: ["texto", "voz"],
      properties: {
        texto: {
          type: "array",
          items: { $ref: "#/components/schemas/CanalDeTexto" },
          description:
            "Channels that exist now; with a wildcard, `*` comes last and covers channels created later.",
        },
        voz: { type: "array", items: { $ref: "#/components/schemas/CanalDeVoz" } },
      },
    },
    intents: {
      type: "array",
      items: { type: "string", enum: ["MESSAGES", "MEMBERS", "ROOMS", "PRESENCE"] },
    },
    iceServers: { type: "array", items: { $ref: "#/components/schemas/ServidorIce" } },
    limites: { $ref: "#/components/schemas/Limites" },
  },
};

export const identidadeDoBot = {
  type: "object",
  required: ["id", "usuario", "exibicao"],
  properties: {
    id: texto("Bot ID (the same in messages, the gateway and the panel)."),
    usuario: texto("Bot login, what goes after `@`.", "musica"),
    exibicao: texto("Name shown in chat.", "Música"),
  },
};

export const sessaoAberta = {
  type: "object",
  required: ["sessao", "expiraEm", "bot", "gateway"],
  properties: {
    sessao: texto("15-minute JWT for `identify` and the Bearer header."),
    expiraEm: { type: "integer", description: "Epoch in ms.", example: 1792880000000 },
    bot: { $ref: "#/components/schemas/BotPublico" },
    gateway: { $ref: "#/components/schemas/Gateway" },
  },
};

export const botPublico = {
  type: "object",
  required: ["id", "nome", "exibicao", "usuario", "intents", "canaisTexto", "canaisVoz"],
  properties: {
    id: texto("Bot ID."),
    nome: texto("Registration name.", "Música"),
    exibicao: texto("Display name.", "Música"),
    usuario: texto("Login (`@musica`)."),
    intents: { type: "array", items: { type: "string" } },
    canaisTexto: { type: "array", items: { $ref: "#/components/schemas/CanalDeTexto" } },
    canaisVoz: {
      type: "array",
      items: { type: "string" },
      description: "Allowed codes; `*` = all.",
      example: ["PATIO"],
    },
    prefixo: { type: ["string", "null"] },
    webhookUrl: { type: ["string", "null"] },
    webhook: { type: "boolean", description: "Whether a webhook secret exists (never the secret itself)." },
    criadoEm: { type: ["integer", "null"] },
    atualizadoEm: { type: ["integer", "null"] },
    ultimoUsoEm: { type: ["integer", "null"] },
    desativadoEm: { type: ["integer", "null"] },
  },
};

export const anexo = {
  type: "object",
  required: ["nome", "mime", "tamanho", "url"],
  properties: {
    nome: texto("File name.", "recado.wav"),
    mime: texto("File type.", "audio/wav"),
    tamanho: { type: "integer", example: 9644 },
    url: texto(
      "Signed URL (relative to the server) — usable directly in `<audio>`/`<img>`.",
      "/chat/arquivos/8c2f?exp=1793&sig=…",
    ),
  },
};

export const previa = {
  type: ["object", "null"],
  properties: {
    url: texto(),
    titulo: { type: ["string", "null"] },
    descricao: { type: ["string", "null"] },
    imagem: { type: ["string", "null"] },
    site: texto(),
  },
};

export const mensagem = {
  type: "object",
  required: ["id", "autor", "autorBot", "criadaEm"],
  properties: {
    id: texto("Message ID."),
    sala: texto("Channel where it was published (filled in responses)."),
    autor: texto("Display name of the author.", "Música"),
    autorId: {
      type: ["string", "null"],
      description: "Bot/account ID; `null` for guests and old messages.",
    },
    autorBot: { type: "boolean", description: "The author is a bot (including this one)." },
    tipo: { type: "string", enum: ["texto", "arquivo", "voz"] },
    texto: { type: ["string", "null"] },
    criadaEm: { type: "integer" },
    fixadaEm: { type: ["integer", "null"] },
    fixadaPor: { type: ["string", "null"] },
    arquivo: { oneOf: [{ $ref: "#/components/schemas/Anexo" }, { type: "null" }] },
    previa: { $ref: "#/components/schemas/Previa" },
  },
};

export const comandoAnunciado = {
  type: "object",
  required: ["nome"],
  properties: {
    nome: texto("Sem o prefixo; `[a-z0-9_-]{1,24}`.", "tocar"),
    descricao: texto("Up to 80 characters; appears in autocomplete.", "toca uma faixa"),
  },
};

export const historico = {
  type: "object",
  required: ["sala", "mensagens", "temMais"],
  properties: {
    sala: { $ref: "#/components/schemas/CodigoDeSala" },
    mensagens: {
      type: "array",
      items: { $ref: "#/components/schemas/Mensagem" },
      description: "From oldest to newest (up to 100).",
    },
    temMais: { type: "boolean", description: "Swipe `antesDe` to bring up the previous page." },
  },
};

/**
 * All, by name, to OpenAPI's `components.schemas`.
 */
export const schemas = {
  Erro: erro,
  CodigoDeSala: codigoDeSala,
  CanalDeTexto: canalDeTexto,
  CanalDeVoz: canalDeVoz,
  ServidorIce: servidorIce,
  Limites: limites,
  Gateway: gateway,
  IdentidadeDoBot: identidadeDoBot,
  Descoberta: descoberta,
  SessaoAberta: sessaoAberta,
  BotPublico: botPublico,
  Anexo: anexo,
  Previa: previa,
  Mensagem: mensagem,
  Historico: historico,
};
