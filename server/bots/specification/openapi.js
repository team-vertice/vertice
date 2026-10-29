// OpenAPI 3.1 for the bots API (HTTP). Source: `server/bots/api.js` and
// `server/bots/README.md`; the `contract-api.test.js` test confirms that there is no
// divergence. The JSON served at `GET /api/bots/openapi.json` comes from here.
import { CONTRATO, LIMITES } from "../contract.js";
import { caminhos } from "./paths.js";
import { schemas } from "./schemas.js";

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "Vértice — bots API",
    version: CONTRATO,
    license: { name: "Internal use", identifier: "LicenseRef-Proprietario" },
    summary: "HTTP for bots: discovery, session, messages (text and voice) and webhook.",
    description: [
      "Contract between the Vértice server and the bot program (the `@vertice/bot-sdk` SDK is a client of this contract).",
      "",
      "**Credentials.** `Authorization: Bot vtb_…` (the panel token) or `Authorization: Bearer <session>`, obtained from `POST /api/bots/session` and valid for 15 minutes. The webhook is the exception: the secret goes in the URL.",
      "",
      "**Gateway.** Real time is not HTTP: it is the WebSocket at `/bots/gateway`, described in AsyncAPI (`GET /api/bots/asyncapi.json`). Discovery's `gateway.url` is computed from the request host.",
      "",
      "**Wildcard.** In `canaisTexto`/`canaisVoz`, `\"*\"` allows every channel of that type, including ones created later. An explicit channel wins over the wildcard.",
    ].join("\n"),
    "x-contrato": CONTRATO,
    "x-limites": LIMITES,
  },
  servers: [
    {
      url: "{baseUrl}",
      description: "Vértice server (HTTP and WebSocket on the same host).",
      variables: {
        baseUrl: { default: "http://localhost:8080", description: "Root without a trailing slash." },
      },
    },
  ],
  security: [{ tokenDoBot: [] }],
  tags: [
    { name: "Discovery", description: "What this bot can do." },
    { name: "Session", description: "Token → short session." },
    { name: "Messages", description: "Text, audio and history." },
    { name: "Webhook", description: "Publicar sem processo rodando." },
    { name: "Documentation", description: "The contracts themselves." },
  ],
  paths: caminhos,
  components: {
    securitySchemes: {
      tokenDoBot: {
        type: "apiKey",
        in: "header",
        name: "Authorization",
        description:
          "Panel token, in the format `Bot vtb_…` (the prefix `Bot ` is part of the value).",
      },
      sessaoDoBot: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Session from `POST /api/bots/session`.",
      },
    },
    schemas,
  },
};
