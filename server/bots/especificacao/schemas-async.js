// Gateway-exclusive schemas (AsyncAPI does not share those of OpenAPI
// because references `#/components/schemas` would point to another document).
export const mensagem = {
  type: "object",
  required: ["id", "sala", "autor", "autorBot", "criadaEm"],
  properties: {
    id: { type: "string" },
    sala: { type: "string", description: "Canal onde foi publicada.", example: "MURAL" },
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
        "Sala de voz em que quem escreveu está agora (`null` = fora da voz). " +
        "Vem no evento, não no histórico: é o retrato do momento da mensagem.",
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
    actionText: { type: "string", example: "Tocar", description: "Rótulo (title/aria-label)." },
    Icone: { type: "string", description: "SVG inline (`<svg …>`); o cliente sanitiza." },
    styles: {
      description: "CSS do botão: objeto ou string (`background:#111;color:#fff`).",
      oneOf: [{ type: "object" }, { type: "string" }],
    },
  },
};

/**
 * A bot card button, in two formats:
 *
 * - icon: `{ action, Icone, … }` — click triggers the action directly;
 * - text: `{ texto: "… [chave] …", actions: { chave: <AcaoDeBotao> } }` — the card
 *   shows the text and the popup repeats it with each `[chave]` replaced by the button.
 */
export const botaoDeBot = {
  oneOf: [
    {
      type: "object",
      required: ["action", "Icone"],
      properties: {
        action: { type: "string", example: "tocar" },
        Icone: { type: "string", description: "SVG inline do botão." },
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
            "Texto do popup (até 5000 caracteres, quebras de linha preservadas); " +
            "cada `[chave]` casa com uma entrada de `actions`.",
        },
        actions: {
          type: "object",
          maxProperties: 6,
          additionalProperties: { $ref: "#/components/schemas/AcaoDeBotao" },
          description: "Chave usada no texto → ação que o botão dela dispara.",
        },
        Icone: {
          type: "string",
          description:
            "Ícone que substitui o texto no card (o texto continua sendo o do popup).",
        },
        label: {
          type: "string",
          example: "Pedir música",
          description:
            "Rótulo mostrado no card no lugar do texto; com `Icone`, os dois aparecem juntos.",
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
  description: "O `signal` do WebRTC, sem tradução (offer/answer/candidate).",
  properties: {
    type: { type: "string", enum: ["offer", "answer", "candidate"] },
    sdp: { type: "string" },
    candidate: { type: "object" },
  },
};
