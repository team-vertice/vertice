// Bot gateway AsyncAPI 3.0 (`/bots/gateway`). OpenAPI covers HTTP;
// here is the real time: handshake, beat, resume, events and actions.
//
// The envelope is always `{ op, t, d, s }`:
// op → operation number (table below, and in the `x-op` of each message)
// t → event name (only in `dispatch`)
//   d   → body
// s → sequence (only in `dispatch`), used in `resume`
import { CONTRACT, GATEWAY_VERSION, LIMITS } from "../contract.js";
import { CLOSE_CODES } from "../gateway.js";
import {
  acaoDeBotao,
  botaoDeBot,
  comandoAnunciado,
  mensagem,
  servidorIce,
  sinalDeVoz,
} from "./schemas-async.js";

const envelope = (body, extra = {}) => ({
  type: "object",
  required: ["op"],
  properties: {
    op: { type: "integer", description: "Protocol operation." },
    t: { type: "string", description: "Event name (dispatch only)." },
    d: body,
    s: { type: "integer", description: "Sequence (dispatch only)." },
  },
  ...extra,
});

const dispatch = (name, body, resumo) => ({
  name: name,
  title: name,
  summary: resumo,
  contentType: "application/json",
  "x-op": 0,
  "x-evento": name,
  payload: envelope(body, { description: `Event \`${name}\` (op 0).` }),
});

const acao = (tipo, body, resumo) => ({
  name: tipo,
  title: tipo,
  summary: resumo,
  contentType: "application/json",
  "x-op": 4,
  "x-tipo": tipo,
  payload: envelope({
    type: "object",
    required: ["tipo"],
    properties: { tipo: { const: tipo }, ...body.properties },
  }),
});

const peer = {
  type: "object",
  required: ["id", "nome"],
  properties: {
    id: { type: "string", example: "bot:3f2a…" },
    nome: { type: "string", example: "Música" },
    bot: { type: "boolean", example: true },
  },
};

export const asyncapi = {
  asyncapi: "3.1.0",
  info: {
    title: "Vértice — bot gateway",
    version: String(GATEWAY_VERSION),
    description: [
      "WebSocket at `/bots/gateway`, one connection per bot.",
      "",
      "**Flow.** The server sends `hello` (op 10) on open; the bot replies with `identify` (op 2) carrying the session and intents; the server sends `ready` (dispatch) with channels, commands and ICE. From then on: `heartbeat` (op 1) every `heartbeatMs`, with the server replying `heartbeat_ack` (op 11); events arrive as numbered `dispatch` (op 0); actions go out as op 4.",
      "",
      "**Resume.** On reconnect, `resume` (op 6) with `{ sessao, seq }` resends what came after that sequence (the last 200). Without `seq`, the server sends `ready` again.",
      "",
      "**One connection per bot.** Identifying again drops the previous one with 4000.",
      "",
      "**Voice.** Audio does not pass through here: the bot joins the room as one more mesh peer (WebRTC), and the gateway only relays offer/answer/candidate.",
    ].join("\n"),
    "x-contrato": CONTRACT,
    "x-gateway": GATEWAY_VERSION,
    "x-limites": LIMITS,
    "x-heartbeat": {
      intervaloMs: 30_000,
      semSinalFechaMs: 90_000,
      descricao: "With nothing from the bot for 90 s, the server closes with 4009.",
    },
    "x-fechamentos": { ...CLOSE_CODES },
  },
  defaultContentType: "application/json",
  servers: {
    gateway: {
      host: "localhost:8081",
      protocol: "wss",
      pathname: "/bots/gateway",
      description: "The same host as HTTP; `gateway.url` in discovery is ready.",
    },
  },
  channels: {
    gateway: {
      address: "/bots/gateway",
      title: "Gateway",
      description: "The single channel; routing is via the `op`/`t` of the envelope.",
      messages: {},
    },
  },
  operations: {
    enviar: {
      action: "send",
      channel: { $ref: "#/channels/gateway" },
      summary: "What the bot sends",
      messages: [],
    },
    receber: {
      action: "receive",
      channel: { $ref: "#/channels/gateway" },
      summary: "What the server sends",
      messages: [],
    },
  },
  components: {
    messages: {},
    schemas: {
      Mensagem: mensagem,
      ComandoAnunciado: comandoAnunciado,
      BotaoDeBot: botaoDeBot,
      AcaoDeBotao: acaoDeBotao,
      ServidorIce: servidorIce,
      SinalDeVoz: sinalDeVoz,
    },
  },
};

// ---- bot messages (send) ----------------------------------------------

asyncapi.components.messages = {
  hello: {
    name: "hello",
    summary: "First message from the server; sets the heartbeat interval.",
    "x-op": 10,
    payload: envelope({ type: "object", properties: { heartbeatMs: { type: "integer" }, versao: { type: "integer" } } }),
  },
  identify: {
    name: "identify",
    summary: "Presents the session, intents and commands.",
    "x-op": 2,
    payload: envelope({
      type: "object",
      required: ["sessao"],
      properties: {
        sessao: { type: "string", description: "JWT de `POST /api/bots/session`." },
        intents: { type: "array", items: { type: "string", enum: ["MESSAGES", "MEMBERS", "ROOMS", "PRESENCE"] } },
        comandos: { type: "array", items: { $ref: "#/components/schemas/ComandoAnunciado" }, maxItems: 25 },
        botoes: { type: "array", items: { $ref: "#/components/schemas/BotaoDeBot" }, maxItems: 24 },
      },
    }),
  },
  heartbeat: {
    name: "heartbeat",
    summary: "Sends the last sequence received; the server responds `heartbeat_ack`.",
    "x-op": 1,
    payload: envelope({ type: ["integer", "null"], description: "Last `s` received." }),
  },
  resume: {
    name: "resume",
    summary: "Resumes a connection: resends what went past `seq`.",
    "x-op": 6,
    payload: envelope({
      type: "object",
      required: ["sessao"],
      properties: {
        sessao: { type: "string" },
        seq: { type: "integer", description: "Last sequence received; 0 = sends `ready` again." },
        comandos: { type: "array", items: { $ref: "#/components/schemas/ComandoAnunciado" } },
      },
    }),
  },
  heartbeatAck: {
    name: "heartbeat_ack",
    summary: "Resposta ao batimento.",
    "x-op": 11,
    payload: envelope({ type: "null" }),
  },
  acaoMensagem: acao("mensagem", {
    properties: {
      code: { type: "string", description: "Channel with `falar`." },
      texto: { type: "string", maxLength: 4000 },
    },
  }, "Publishes text to the channel (same rules as HTTP)."),
  acaoComandos: acao("comandos", {
    properties: { comandos: { type: "array", items: { $ref: "#/components/schemas/ComandoAnunciado" } } },
  }, "Replaces the announced list without reconnecting."),
  acaoBotoes: acao("botoes", {
    properties: {
      botoes: {
        type: "array",
        maxItems: 24,
        items: { $ref: "#/components/schemas/BotaoDeBot" },
        description: "Card buttons, announced again without reconnecting.",
      },
    },
  }, "Replaces the bot card buttons (effective immediately for everyone in the room)."),
  acaoEntrarNaVoz: acao("voz.entrar", {
    properties: {
      code: { type: "string", description: "Canal de voz liberado." },
      channel: {
        type: "string",
        description: "Alias de `code` usado pelo SDK (`voice.join`).",
      },
    },
  }, "Joins the voice room (the bot becomes one more mesh peer)."),
  acaoSairDaVoz: acao("voz.sair", { properties: {} }, "Leaves the voice room."),
  acaoPresenca: acao("voz.presenca", {
    properties: {
      transmitindo: {
        type: "boolean",
        description: "`true` = the bot is publishing video; `false` = stopped.",
      },
    },
  }, "Announces video streaming (the presence that makes the panel appear in the client)."),
  acaoSinal: acao("voice.signal", {
    properties: {
      para: { type: "string", description: "Id do par (o `id` de `voice.joined`/`voice.peer.joined`)." },
      signal: { $ref: "#/components/schemas/SinalDeVoz" },
    },
  }, "Relays an offer/answer/candidate to a peer in the same room."),
};

// ---- server messages (receive) --------------------------------------

asyncapi.components.messages.ready = dispatch("ready", {
  type: "object",
  properties: {
    bot: { type: "object", properties: { id: { type: "string" }, usuario: { type: "string" }, exibicao: { type: "string" } } },
    canais: {
      type: "object",
      properties: {
        texto: { type: "array", items: { type: "object" } },
        voz: { type: "array", items: { type: "string" } },
      },
    },
    intents: { type: "array", items: { type: "string" } },
    ouvindo: { type: "array", items: { type: "string" }, description: "Channels the subscription applied to." },
    comandos: { type: "array", items: { $ref: "#/components/schemas/ComandoAnunciado" } },
    botoes: { type: "array", items: { $ref: "#/components/schemas/BotaoDeBot" } },
    iceServers: { type: "array", items: { $ref: "#/components/schemas/ServidorIce" } },
    sessao: { type: "string" },
  },
}, "Identified: channels, commands, ICE and the session in use.");

asyncapi.components.messages.messageCreated = dispatch(
  "message.created",
  { $ref: "#/components/schemas/Mensagem" },
  "New message in a channel the bot listens to (respects the prefix). Includes `autorVoz`: the voice room the author is in right now.",
);
asyncapi.components.messages.messageDeleted = dispatch(
  "message.deleted",
  { type: "object", properties: { id: { type: "string" }, sala: { type: "string" } } },
  "Message deleted (or expired) in a channel the bot listens to.",
);
asyncapi.components.messages.mention = dispatch(
  "mention",
  { $ref: "#/components/schemas/Mensagem" },
  "Someone mentioned the bot with `@`: it arrives even in a prefixed channel (and alongside `message.created` when the message also passes the prefix). It also includes `autorVoz`.",
);
asyncapi.components.messages.erro = dispatch(
  "error",
  { type: "object", properties: { codigo: { type: "string", enum: ["canal", "intent", "limite", "chat", "acao", "voz"] }, mensagem: { type: "string" } } },
  "Action refused. Does not close the connection: closing is only for what prevents continuing.",
);
asyncapi.components.messages.voiceJoined = dispatch(
  "voice.joined",
  { type: "object", properties: { code: { type: "string" }, nome: { type: "string" }, eu: { type: "string", description: "Bot ID in the room (resolves a crossed offer)." }, peers: { type: "array", items: peer } } },
  "Joined the voice room; `peers` are those already there.",
);
asyncapi.components.messages.voiceLeft = dispatch(
  "voice.left",
  {
    type: "object",
    properties: {
      code: { type: "string" },
      motivo: {
        type: "string",
        enum: ["pedido", "acesso"],
        description:
          "`pedido`: the bot called `voz.sair`. `acesso`: the server removed the bot from the room because it left the token's voice channel list (edited in the panel).",
      },
    },
  },
  "Left the voice room.",
);
asyncapi.components.messages.voiceSignal = dispatch(
  "voice.signal",
  { type: "object", properties: { de: { type: "string" }, signal: { $ref: "#/components/schemas/SinalDeVoz" } } },
  "Signaling from a peer (offer/answer/candidate).",
);
asyncapi.components.messages.voicePeerJoined = dispatch(
  "voice.peer.joined",
  peer,
  "Someone joined the voice room after the bot.",
);
asyncapi.components.messages.voicePeerLeft = dispatch(
  "voice.peer.left",
  { type: "object", properties: { id: { type: "string" } } },
  "Someone left the voice room.",
);

asyncapi.components.messages.interactionCreated = dispatch(
  "interaction.created",
  {
    type: "object",
    properties: {
      id: { type: "string", example: "int_…" },
      sala: { type: ["string", "null"] },
      action: { type: "string", example: "tocar" },
      actionText: { type: ["string", "null"] },
      texto: { type: ["string", "null"] },
      autor: { type: ["string", "null"] },
      autorId: { type: ["string", "null"] },
      autorVoz: {
        oneOf: [
          {
            type: "object",
            required: ["code", "nome"],
            properties: { code: { type: "string" }, nome: { type: "string" } },
          },
          { type: "null" },
        ],
      },
    },
  },
  "Someone clicked a button on the bot card (includes who clicked and their voice room).",
);

asyncapi.channels.gateway.messages = {
  hello: { $ref: "#/components/messages/hello" },
  identify: { $ref: "#/components/messages/identify" },
  heartbeat: { $ref: "#/components/messages/heartbeat" },
  resume: { $ref: "#/components/messages/resume" },
  heartbeatAck: { $ref: "#/components/messages/heartbeatAck" },
  acaoMensagem: { $ref: "#/components/messages/acaoMensagem" },
  acaoComandos: { $ref: "#/components/messages/acaoComandos" },
  acaoBotoes: { $ref: "#/components/messages/acaoBotoes" },
  acaoEntrarNaVoz: { $ref: "#/components/messages/acaoEntrarNaVoz" },
  acaoSairDaVoz: { $ref: "#/components/messages/acaoSairDaVoz" },
  acaoPresenca: { $ref: "#/components/messages/acaoPresenca" },
  acaoSinal: { $ref: "#/components/messages/acaoSinal" },
  ready: { $ref: "#/components/messages/ready" },
  messageCreated: { $ref: "#/components/messages/messageCreated" },
  messageDeleted: { $ref: "#/components/messages/messageDeleted" },
  mention: { $ref: "#/components/messages/mention" },
  erro: { $ref: "#/components/messages/erro" },
  voiceJoined: { $ref: "#/components/messages/voiceJoined" },
  voiceLeft: { $ref: "#/components/messages/voiceLeft" },
  voiceSignal: { $ref: "#/components/messages/voiceSignal" },
  voicePeerJoined: { $ref: "#/components/messages/voicePeerJoined" },
  voicePeerLeft: { $ref: "#/components/messages/voicePeerLeft" },
  interactionCreated: { $ref: "#/components/messages/interactionCreated" },
};

asyncapi.operations.enviar.messages = [
  { $ref: "#/channels/gateway/messages/identify" },
  { $ref: "#/channels/gateway/messages/heartbeat" },
  { $ref: "#/channels/gateway/messages/resume" },
  { $ref: "#/channels/gateway/messages/acaoMensagem" },
  { $ref: "#/channels/gateway/messages/acaoComandos" },
  { $ref: "#/channels/gateway/messages/acaoBotoes" },
  { $ref: "#/channels/gateway/messages/acaoEntrarNaVoz" },
  { $ref: "#/channels/gateway/messages/acaoSairDaVoz" },
  { $ref: "#/channels/gateway/messages/acaoPresenca" },
  { $ref: "#/channels/gateway/messages/acaoSinal" },
];

asyncapi.operations.receber.messages = [
  { $ref: "#/channels/gateway/messages/hello" },
  { $ref: "#/channels/gateway/messages/heartbeatAck" },
  { $ref: "#/channels/gateway/messages/ready" },
  { $ref: "#/channels/gateway/messages/messageCreated" },
  { $ref: "#/channels/gateway/messages/messageDeleted" },
  { $ref: "#/channels/gateway/messages/mention" },
  { $ref: "#/channels/gateway/messages/erro" },
  { $ref: "#/channels/gateway/messages/voiceJoined" },
  { $ref: "#/channels/gateway/messages/voiceLeft" },
  { $ref: "#/channels/gateway/messages/voiceSignal" },
  { $ref: "#/channels/gateway/messages/voicePeerJoined" },
  { $ref: "#/channels/gateway/messages/voicePeerLeft" },
  { $ref: "#/channels/gateway/messages/interactionCreated" },
];
