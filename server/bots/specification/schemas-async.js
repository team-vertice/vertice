// Gateway-exclusive schemas (AsyncAPI does not share those of OpenAPI
// because references `#/components/schemas` would point to another document).
export const mensagem = {
  type: "object",
  required: ["id", "sala", "autor", "autorBot", "criadaEm"],
  properties: {
    id: { type: "string" },
    sala: { type: "string", description: "Channel where it was published.", example: "MURAL" },
    autor: { type: "string", example: "Música" },
    autorId: { type: ["string", "null"] },
    autorBot: { type: "boolean" },
    autorVoz: {
      oneOf: [
        {
          type: "object",
          required: ["code", "nome"],
          properties: {
            code: { type: "string", example: "PATIO" },
            nome: { type: "string", example: "Pátio" },
          },
        },
        { type: "null" },
      ],
      description:
        "Voice room the author is in right now (`null` = not in voice). " +
        "Comes in the event, not in history: it is a snapshot of the message moment.",
    },
    tipo: { type: "string", enum: ["texto", "arquivo", "voz"] },
    texto: { type: ["string", "null"] },
    criadaEm: { type: "integer" },
    fixadaEm: { type: ["integer", "null"] },
    arquivo: {
      oneOf: [
        {
          type: "object",
          properties: {
            nome: { type: "string" },
            mime: { type: "string" },
            tamanho: { type: "integer" },
            url: { type: "string" },
          },
        },
        { type: "null" },
      ],
    },
    previa: { type: ["object", "null"] },
  },
};

export const comandoAnunciado = {
  type: "object",
  required: ["nome"],
  properties: {
    nome: { type: "string", example: "tocar" },
    descricao: { type: "string", example: "toca uma faixa" },
  },
};

/**
 * What a click triggers and how it is designed (text key or icon item).
 */
export const acaoDeBotao = {
  type: "object",
  required: ["action"],
  properties: {
    action: { type: "string", example: "tocar", pattern: "^[a-z0-9_.-]{1,32}$" },
    actionText: { type: "string", example: "Tocar", description: "Label (title/aria-label)." },
    Icone: { type: "string", description: "Inline SVG (`<svg …>`); the client sanitizes it." },
    styles: {
      description: "Button CSS: object or string (`background:#111;color:#fff`).",
      oneOf: [{ type: "object" }, { type: "string" }],
    },
  },
};

/**
 * A bot card button, in two formats:
 *
 * - icon: `{ action, Icone, … }` — click triggers the action directly;
 * - text: `{ texto: "… [chave] …", actions: { chave: <AcaoDeBotao> } }` — the card
 * shows the text and the popup repeats it with each `[chave]` replaced by the button.
 */
export const botaoDeBot = {
  oneOf: [
    {
      type: "object",
      required: ["action", "Icone"],
      properties: {
        action: { type: "string", example: "tocar" },
        Icone: { type: "string", description: "Button inline SVG." },
        actionText: { type: "string", example: "Tocar" },
        styles: { oneOf: [{ type: "object" }, { type: "string" }] },
      },
    },
    {
      type: "object",
      required: ["texto", "actions"],
      properties: {
        texto: {
          type: "string",
          maxLength: 5000,
          example: "exemplo de texto interativo [abrir] e mais [fechar]",
          description:
            "Popup text (up to 5000 characters, line breaks preserved); " +
            "each `[key]` matches an entry in `actions`.",
        },
        actions: {
          type: "object",
          maxProperties: 6,
          additionalProperties: { $ref: "#/components/schemas/AcaoDeBotao" },
          description: "Key used in the text → action that its button triggers.",
        },
        Icone: {
          type: "string",
          description:
            "Icon that replaces the text on the card (the popup still shows the text).",
        },
        label: {
          type: "string",
          example: "Pedir música",
          description:
            "Label shown on the card instead of the text; with `Icone`, both appear together.",
        },
      },
    },
  ],
};

export const servidorIce = {
  type: "object",
  required: ["urls"],
  properties: {
    urls: { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] },
    username: { type: "string" },
    credential: { type: "string" },
  },
};

export const sinalDeVoz = {
  type: "object",
  description: "The WebRTC `signal`, unchanged (offer/answer/candidate).",
  properties: {
    type: { type: "string", enum: ["offer", "answer", "candidate"] },
    sdp: { type: "string" },
    candidate: { type: "object" },
  },
};
