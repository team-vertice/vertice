// Schemas shared by both contracts (OpenAPI and AsyncAPI).
//
// They are the description of what `server/bots/` already does — the source of truth continues
// being the code; these objects are what SDK reads to not get out of sync.
// A test (`contrato-api.test.js`) compares the two things and breaks when
// someone moves one without moving the other.

const texto = (description, exemplo) => ({
  type: "string",
  ...(description ? { description: description } : {}),
  ...(exemplo !== undefined ? { example: exemplo } : {}),
});

export const codigoDeSala = {
  type: "string",
  pattern: "^[A-Z0-9_-]{3,8}$",
  description: "Código da sala/canal, como o `code` do Vértice.",
  example: "MURAL",
};

export const erro = {
  type: "object",
  required: ["erro"],
  properties: {
    erro: texto("Mensagem pronta para mostrar.", "O bot não pode escrever em MURAL."),
    codigo: {
      type: "string",
      description: "Código estável para o programa decidir o que fazer.",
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
    code: texto("Código do canal; `*` é o curinga de todos os canais de texto.", "MURAL"),
    nome: texto("Nome que as pessoas veem; cai no código se a sala sumiu.", "Mural"),
    escutar: { type: "boolean", description: "O bot recebe eventos deste canal." },
    falar: { type: "boolean", description: "O bot pode escrever neste canal." },
    prefixo: {
      type: ["string", "null"],
      description: "Prefixo de comando do canal; `null` = recebe tudo o que escuta.",
      example: "!",
    },
  },
};

export const canalDeVoz = {
  type: "object",
  required: ["code", "nome"],
  properties: {
    code: texto("Código do canal de voz; `*` é o curinga.", "PATIO"),
    nome: texto("Nome que as pessoas veem.", "Pátio"),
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
    username: texto("Usuário do TURN, quando houver."),
    credential: texto("Credencial do TURN, quando houver."),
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
    versao: { type: "integer", example: 1, description: "Versão do protocolo do gateway." },
    url: texto("Endereço WebSocket (wss:// ou ws://).", "wss://vertice.exemplo/bots/gateway"),
    heartbeatMs: { type: "integer", example: 30000 },
  },
};

export const descoberta = {
  type: "object",
  required: ["contrato", "bot", "gateway", "canais", "intents", "iceServers", "limites"],
  properties: {
    contrato: texto("Versão do contrato (muda só quando quebra).", "2026-10"),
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
            "Canais que existem agora; com curinga, o `*` vem no fim e cobre os criados depois.",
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
    id: texto("Id do bot (o mesmo em mensagens, no gateway e no painel)."),
    usuario: texto("Login do bot, o que entra no `@`.", "musica"),
    exibicao: texto("Nome que aparece no chat.", "Música"),
  },
};

export const sessaoAberta = {
  type: "object",
  required: ["sessao", "expiraEm", "bot", "gateway"],
  properties: {
    sessao: texto("JWT de 15 min para o `identify` e para o header Bearer."),
    expiraEm: { type: "integer", description: "Epoch em ms.", example: 1792880000000 },
    bot: { $ref: "#/components/schemas/BotPublico" },
    gateway: { $ref: "#/components/schemas/Gateway" },
  },
};

export const botPublico = {
  type: "object",
  required: ["id", "nome", "exibicao", "usuario", "intents", "canaisTexto", "canaisVoz"],
  properties: {
    id: texto("Id do bot."),
    nome: texto("Nome de cadastro.", "Música"),
    exibicao: texto("Nome que aparece.", "Música"),
    usuario: texto("Login (`@musica`)."),
    intents: { type: "array", items: { type: "string" } },
    canaisTexto: { type: "array", items: { $ref: "#/components/schemas/CanalDeTexto" } },
    canaisVoz: {
      type: "array",
      items: { type: "string" },
      description: "Códigos liberados; `*` = todos.",
      example: ["PATIO"],
    },
    prefixo: { type: ["string", "null"] },
    webhookUrl: { type: ["string", "null"] },
    webhook: { type: "boolean", description: "Existe segredo de webhook? (nunca o segredo)." },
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
    nome: texto("Nome do arquivo.", "recado.wav"),
    mime: texto("Tipo do arquivo.", "audio/wav"),
    tamanho: { type: "integer", example: 9644 },
    url: texto(
      "URL assinada (relativa ao servidor) — vale direto em `<audio>`/`<img>`.",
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
    id: texto("Id da mensagem."),
    sala: texto("Canal onde foi publicada (preenchido nas respostas)."),
    autor: texto("Nome de exibição de quem escreveu.", "Música"),
    autorId: {
      type: ["string", "null"],
      description: "Id do bot/conta; `null` em visitante e em mensagem antiga.",
    },
    autorBot: { type: "boolean", description: "Quem escreveu é um bot (inclusive este)." },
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
    descricao: texto("Até 80 caracteres; aparece no autocompletar.", "toca uma faixa"),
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
      description: "Da mais antiga para a mais nova (até 100).",
    },
    temMais: { type: "boolean", description: "Passe `antesDe` para trazer a página anterior." },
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
