// Schemas exclusivos do gateway (o AsyncAPI não compartilha os do OpenAPI
// porque as referências `#/components/schemas` apontariam para outro documento).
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
