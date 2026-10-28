// OpenAPI 3.1 for the bots API (HTTP). Source: `server/bots/api.js` and
// `server/bots/README.md`; the `contrato-api.test.js` test confirms that there is no
// divergence. The JSON served at `GET /api/bots/openapi.json` comes from here.
import { CONTRATO, LIMITES } from "../contrato.js";
import { caminhos } from "./caminhos.js";
import { schemas } from "./schemas.js";

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "Vértice — API dos bots",
    version: CONTRATO,
    license: { name: "Uso interno", identifier: "LicenseRef-Proprietario" },
    summary: "HTTP dos bots: descoberta, sessão, mensagens (texto e voz) e webhook.",
    description: [
      "Contrato entre o servidor do Vértice e o programa do bot (o SDK `@vertice/bot-sdk` é um cliente deste contrato).",
      "",
      "**Credenciais.** `Authorization: Bot vtb_…` (o token do painel) ou `Authorization: Bearer <sessão>`, obtida em `POST /api/bots/session` e válida por 15 minutos. O webhook é a exceção: o segredo vai na URL.",
      "",
      "**Gateway.** O tempo real não é HTTP: é o WebSocket em `/bots/gateway`, descrito no AsyncAPI (`GET /api/bots/asyncapi.json`). O `gateway.url` da descoberta é calculado a partir do host do pedido.",
      "",
      "**Curinga.** Em `canaisTexto`/`canaisVoz`, `\"*\"` libera todos os canais do tipo, inclusive os criados depois. Canal explícito vence o curinga.",
    ].join("\n"),
    "x-contrato": CONTRATO,
    "x-limites": LIMITES,
  },
  servers: [
    {
      url: "{baseUrl}",
      description: "Servidor do Vértice (HTTP e WebSocket no mesmo host).",
      variables: {
        baseUrl: { default: "http://localhost:8080", description: "Raiz sem barra no fim." },
      },
    },
  ],
  security: [{ tokenDoBot: [] }],
  tags: [
    { name: "Descoberta", description: "O que este bot pode fazer." },
    { name: "Sessão", description: "Token → sessão curta." },
    { name: "Mensagens", description: "Texto, áudio e histórico." },
    { name: "Webhook", description: "Publicar sem processo rodando." },
    { name: "Documentação", description: "Os próprios contratos." },
  ],
  paths: caminhos,
  components: {
    securitySchemes: {
      tokenDoBot: {
        type: "apiKey",
        in: "header",
        name: "Authorization",
        description:
          "Token do painel, no formato `Bot vtb_…` (o prefixo `Bot ` faz parte do valor).",
      },
      sessaoDoBot: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Sessão de `POST /api/bots/session`.",
      },
    },
    schemas,
  },
};
