// AsyncAPI 3.0 do gateway dos bots (`/bots/gateway`). O OpenAPI cobre o HTTP;
// aqui está o tempo real: handshake, batimento, retomada, eventos e ações.
//
// O envelope é sempre `{ op, t, d, s }`:
//   op  → número da operação (tabela abaixo, e no `x-op` de cada mensagem)
//   t   → nome do evento (só em `dispatch`)
//   d   → corpo
//   s   → sequência (só em `dispatch`), usada no `resume`
import { CONTRATO, GATEWAY_VERSAO, LIMITES } from "../contrato.js";
import { FECHAMENTOS } from "../gateway.js";
import {
  acaoDeBotao,
  botaoDeBot,
  comandoAnunciado,
  mensagem,
  servidorIce,
  sinalDeVoz,
} from "./schemas-async.js";

const envelope = (corpo, extra = {}) => ({
  type: "object",
  required: ["op"],
  properties: {
    op: { type: "integer", description: "Operação do protocolo." },
    t: { type: "string", description: "Nome do evento (só dispatch)." },
    d: corpo,
    s: { type: "integer", description: "Sequência (só dispatch)." },
  },
  ...extra,
});

const dispatch = (nome, corpo, resumo) => ({
  name: nome,
  title: nome,
  summary: resumo,
  contentType: "application/json",
  "x-op": 0,
  "x-evento": nome,
  payload: envelope(corpo, { description: `Evento \`${nome}\` (op 0).` }),
});

const acao = (tipo, corpo, resumo) => ({
  name: tipo,
  title: tipo,
  summary: resumo,
  contentType: "application/json",
  "x-op": 4,
  "x-tipo": tipo,
  payload: envelope({
    type: "object",
    required: ["tipo"],
    properties: { tipo: { const: tipo }, ...corpo.properties },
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
    title: "Vértice — gateway dos bots",
    version: String(GATEWAY_VERSAO),
    description: [
      "WebSocket em `/bots/gateway`, uma conexão por bot.",
      "",
      "**Fluxo.** O servidor manda `hello` (op 10) na abertura; o bot responde com `identify` (op 2) levando a sessão e as intents; o servidor manda `ready` (dispatch) com canais, comandos e ICE. Daí em diante: `heartbeat` (op 1) a cada `heartbeatMs`, com o servidor respondendo `heartbeat_ack` (op 11); eventos chegam como `dispatch` (op 0) numerados; ações saem como op 4.",
      "",
      "**Retomada.** Ao reconectar, `resume` (op 6) com `{ sessao, seq }` reenvia o que passou daquela sequência (as últimas 200). Sem `seq`, o servidor manda `ready` de novo.",
      "",
      "**Uma conexão por bot.** Identificar de novo derruba a anterior com 4000.",
      "",
      "**Voz.** O áudio não passa por aqui: o bot entra na sala como mais um par da malha (WebRTC) e o gateway só repassa oferta/resposta/candidato.",
    ].join("\n"),
    "x-contrato": CONTRATO,
    "x-gateway": GATEWAY_VERSAO,
    "x-limites": LIMITES,
    "x-heartbeat": {
      intervaloMs: 30_000,
      semSinalFechaMs: 90_000,
      descricao: "Sem nada do bot por 90 s, o servidor fecha com 4009.",
    },
    "x-fechamentos": { ...FECHAMENTOS },
  },
  defaultContentType: "application/json",
  servers: {
    gateway: {
      host: "localhost:8080",
      protocol: "wss",
      pathname: "/bots/gateway",
      description: "O mesmo host do HTTP; `gateway.url` na descoberta já vem pronto.",
    },
  },
  channels: {
    gateway: {
      address: "/bots/gateway",
      title: "Gateway",
      description: "O canal único; o roteamento é pelo `op`/`t` do envelope.",
      messages: {},
    },
  },
  operations: {
    enviar: {
      action: "send",
      channel: { $ref: "#/channels/gateway" },
      summary: "O que o bot manda",
      messages: [],
    },
    receber: {
      action: "receive",
      channel: { $ref: "#/channels/gateway" },
      summary: "O que o servidor manda",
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

// ---- mensagens do bot (send) ----------------------------------------------

asyncapi.components.messages = {
  hello: {
    name: "hello",
    summary: "Primeira mensagem do servidor; diz o ritmo do batimento.",
    "x-op": 10,
    payload: envelope({ type: "object", properties: { heartbeatMs: { type: "integer" }, versao: { type: "integer" } } }),
  },
  identify: {
    name: "identify",
    summary: "Apresenta a sessão, as intents e os comandos.",
    "x-op": 2,
    payload: envelope({
      type: "object",
      required: ["sessao"],
      properties: {
        sessao: { type: "string", description: "JWT de `POST /api/bots/session`." },
        intents: { type: "array", items: { type: "string", enum: ["MESSAGES", "MEMBERS", "ROOMS", "PRESENCE"] } },
        comandos: { type: "array", items: { $ref: "#/components/schemas/ComandoAnunciado" }, maxItems: 25 },
        botoes: { type: "array", items: { $ref: "#/components/schemas/BotaoDeBot" }, maxItems: 6 },
      },
    }),
  },
  heartbeat: {
    name: "heartbeat",
    summary: "Manda a última sequência recebida; o servidor responde `heartbeat_ack`.",
    "x-op": 1,
    payload: envelope({ type: ["integer", "null"], description: "Último `s` recebido." }),
  },
  resume: {
    name: "resume",
    summary: "Retoma uma conexão: reenvia o que passou de `seq`.",
    "x-op": 6,
    payload: envelope({
      type: "object",
      required: ["sessao"],
      properties: {
        sessao: { type: "string" },
        seq: { type: "integer", description: "Última sequência recebida; 0 = manda `ready` de novo." },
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
      code: { type: "string", description: "Canal com `falar`." },
      texto: { type: "string", maxLength: 4000 },
    },
  }, "Publica texto no canal (mesmas regras do HTTP)."),
  acaoComandos: acao("comandos", {
    properties: { comandos: { type: "array", items: { $ref: "#/components/schemas/ComandoAnunciado" } } },
  }, "Troca a lista anunciada, sem reconectar."),
  acaoBotoes: acao("botoes", {
    properties: {
      botoes: {
        type: "array",
        maxItems: 6,
        items: { $ref: "#/components/schemas/BotaoDeBot" },
        description: "Botões do card, anunciados de novo sem reconectar.",
      },
    },
  }, "Troca os botões do card do bot (vale na hora, para quem está na sala)."),
  acaoEntrarNaVoz: acao("voz.entrar", {
    properties: { code: { type: "string", description: "Canal de voz liberado." } },
  }, "Entra na sala de voz (o bot vira mais um par da malha)."),
  acaoSairDaVoz: acao("voz.sair", { properties: {} }, "Sai da sala de voz."),
  acaoPresenca: acao("voz.presenca", {
    properties: {
      transmitindo: {
        type: "boolean",
        description: "`true` = o bot está publicando vídeo; `false` = parou.",
      },
    },
  }, "Anuncia a transmissão de vídeo (a presença que faz o painel nascer no cliente)."),
  acaoSinal: acao("voice.signal", {
    properties: {
      para: { type: "string", description: "Id do par (o `id` de `voice.joined`/`voice.peer.joined`)." },
      signal: { $ref: "#/components/schemas/SinalDeVoz" },
    },
  }, "Repassa oferta/resposta/candidato a um par da mesma sala."),
};

// ---- mensagens do servidor (receive) --------------------------------------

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
    ouvindo: { type: "array", items: { type: "string" }, description: "Canais em que a inscrição valeu." },
    comandos: { type: "array", items: { $ref: "#/components/schemas/ComandoAnunciado" } },
    botoes: { type: "array", items: { $ref: "#/components/schemas/BotaoDeBot" } },
    iceServers: { type: "array", items: { $ref: "#/components/schemas/ServidorIce" } },
    sessao: { type: "string" },
  },
}, "Identificado: canais, comandos, ICE e a sessão em uso.");

asyncapi.components.messages.messageCreated = dispatch(
  "message.created",
  { $ref: "#/components/schemas/Mensagem" },
  "Mensagem nova num canal que o bot escuta (respeita o prefixo). Traz `autorVoz`: onde quem escreveu está na voz agora.",
);
asyncapi.components.messages.messageDeleted = dispatch(
  "message.deleted",
  { type: "object", properties: { id: { type: "string" }, sala: { type: "string" } } },
  "Mensagem apagada (ou expirada) num canal que o bot escuta.",
);
asyncapi.components.messages.mention = dispatch(
  "mention",
  { $ref: "#/components/schemas/Mensagem" },
  "Chamaram o bot com `@`: chega mesmo em canal com prefixo (e junto de `message.created` quando ele também passa no prefixo). Também traz `autorVoz`.",
);
asyncapi.components.messages.erro = dispatch(
  "error",
  { type: "object", properties: { codigo: { type: "string", enum: ["canal", "intent", "limite", "chat", "acao", "voz"] }, mensagem: { type: "string" } } },
  "Ação recusada. Não fecha a conexão: fechar é para o que impede continuar.",
);
asyncapi.components.messages.voiceJoined = dispatch(
  "voice.joined",
  { type: "object", properties: { code: { type: "string" }, nome: { type: "string" }, eu: { type: "string", description: "Id do bot na sala (resolve a oferta cruzada)." }, peers: { type: "array", items: peer } } },
  "Entrou na sala de voz; `peers` são os que já estavam lá.",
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
          "`pedido`: o bot chamou `voz.sair`. `acesso`: o servidor tirou o bot da sala porque ela saiu da lista de canais de voz do token (editada no painel).",
      },
    },
  },
  "Saiu da sala de voz.",
);
asyncapi.components.messages.voiceSignal = dispatch(
  "voice.signal",
  { type: "object", properties: { de: { type: "string" }, signal: { $ref: "#/components/schemas/SinalDeVoz" } } },
  "Sinalização de um par (oferta/resposta/candidato).",
);
asyncapi.components.messages.voicePeerJoined = dispatch(
  "voice.peer.joined",
  peer,
  "Alguém entrou na sala de voz depois do bot.",
);
asyncapi.components.messages.voicePeerLeft = dispatch(
  "voice.peer.left",
  { type: "object", properties: { id: { type: "string" } } },
  "Alguém saiu da sala de voz.",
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
  "Alguém clicou num botão do card do bot (traz quem clicou e a voz dele).",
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
