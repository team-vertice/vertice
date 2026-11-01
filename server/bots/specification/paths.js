// The OpenAPI paths, separated from the metadata to fit into a single file.
// Local helpers: the rest of the document doesn't need them.
const json = (schema, exemplo) => ({
  "application/json": {
    schema,
    ...(exemplo ? { example: exemplo } : {}),
  },
});

const erro = (description) => ({
  description: description,
  content: json({ $ref: "#/components/schemas/Erro" }),
});

const respostasComuns = {
  401: erro("Token/session refused (or bot disabled)."),
  403: erro("The bot cannot do this in this channel."),
  429: erro("Rate limit exceeded."),
};

const parametroDoCanal = {
  name: "code",
  in: "path",
  required: true,
  description: "Channel code.",
  schema: { $ref: "#/components/schemas/CodigoDeSala" },
};

const corpoDeMensagem = {
  required: true,
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["content"],
        properties: { content: { type: "string", maxLength: 4000 } },
      },
      example: { content: "tocando agora: Chico Buarque" },
    },
    "audio/*": {
      schema: {
        type: "string",
        format: "binary",
        description:
          "**Raw** body with the audio (or any file). The real type comes in the " +
          "`Content-Type`; `X-Vertice-Nome` sets the name and `X-Vertice-Tipo: voz` makes " +
          "the item appear as a voice message.",
      },
    },
    "application/octet-stream": {
      schema: {
        type: "string",
        format: "binary",
        description: "File with no known type — becomes a regular attachment.",
      },
    },
  },
};

const corpoPublicado = json({
  type: "object",
  required: ["mensagem"],
  properties: { mensagem: { $ref: "#/components/schemas/Mensagem" } },
});

export const caminhos = {
  "/api/bots/gateway": {
    get: {
      tags: ["Discovery"],
      operationId: "descobrir",
      summary: "Descobre o contrato, os canais e os limites",
      description:
        "Everything the program needs to operate: identity, gateway URL, " +
        "allowed channels (with the wildcard already resolved), intents, ICE for voice and " +
        "limits. It does not open a session: it is the first request from a bot.",
      security: [{ tokenDoBot: [] }],
      responses: {
        200: {
          description: "Contrato do bot.",
          content: json({ $ref: "#/components/schemas/Descoberta" }),
        },
        ...respostasComuns,
      },
    },
  },
  "/api/bots/session": {
    post: {
      tags: ["Session"],
      operationId: "abrirSessao",
      summary: "Exchange token for a 15-minute session",
      description:
        "Only accepts `Authorization: Bot vtb_…` (a session cannot open another session). " +
        "Limit of 1 start per minute per bot; use `resume` on the gateway instead of " +
        "requesting a session on every reconnect.",
      security: [{ tokenDoBot: [] }],
      responses: {
        200: {
          description: "Short session.",
          content: json({ $ref: "#/components/schemas/SessaoAberta" }),
        },
        ...respostasComuns,
      },
    },
  },
  "/api/bots/me": {
    get: {
      tags: ["Discovery"],
      operationId: "eu",
      summary: "Identity and configuration resolved (diagnostics)",
      description: "Accepts token or session; returns the discovery plus `configuracao`.",
      responses: {
        200: {
          description: "Discovery + configuration.",
          content: json({
            allOf: [
              { $ref: "#/components/schemas/Descoberta" },
              {
                type: "object",
                properties: {
                  configuracao: { $ref: "#/components/schemas/BotPublico" },
                },
              },
            ],
          }),
        },
        ...respostasComuns,
      },
    },
  },
  "/api/bots/channels/{code}/messages": {
    parameters: [parametroDoCanal],
    get: {
      tags: ["Messages"],
      operationId: "historico",
      summary: "Channel history (100 per page)",
      description: "Requires the channel with `escutar`; the wildcard counts here.",
      parameters: [
        {
          name: "antesDe",
          in: "query",
          required: false,
          description: "Epoch in ms: returns items before this one.",
          schema: { type: "integer" },
        },
      ],
      responses: {
        200: {
          description: "History page.",
          content: json({ $ref: "#/components/schemas/Historico" }),
        },
        ...respostasComuns,
      },
    },
    post: {
      tags: ["Messages"],
      operationId: "publicar",
      summary: "Publish text or file/audio on the channel",
      description: [
        "Two bodies on the same route, chosen by `Content-Type`:",
        "",
        "- `application/json` with `{ \"content\": \"…\" }` → text message;",
        "- any other type → the **raw** body is stored as a file. For",
        "  a voice message, send `X-Vertice-Nome` and `X-Vertice-Tipo: voz`.",
        "",
        "Requires the channel with `falar`. The burst is 30 messages per minute.",
      ].join("\n"),
      parameters: [
        {
          name: "X-Vertice-Nome",
          in: "header",
          required: false,
          description: "File name (raw body only).",
          schema: { type: "string", example: "recado.wav" },
        },
        {
          name: "X-Vertice-Tipo",
          in: "header",
          required: false,
          description: "`voz` marks the item as a voice message.",
          schema: { type: "string", enum: ["voz", "arquivo"] },
        },
      ],
      requestBody: corpoDeMensagem,
      responses: {
        201: { description: "Item publicado.", content: corpoPublicado },
        413: erro("File larger than the chat limit (`VERTICE_CHAT_MAX_MB`)."),
        ...respostasComuns,
      },
    },
  },
  "/api/bots/messages/{id}": {
    delete: {
      tags: ["Messages"],
      operationId: "apagar",
      summary: "Delete a message from the bot itself",
      parameters: [
        { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        {
          name: "canal",
          in: "query",
          required: true,
          description: "Channel where the message is.",
          schema: { $ref: "#/components/schemas/CodigoDeSala" },
        },
      ],
      responses: { 204: { description: "Apagada." }, ...respostasComuns },
    },
  },
  "/api/bots/webhook/{segredo}": {
    post: {
      tags: ["Webhook"],
      operationId: "publicarPeloWebhook",
      summary: "Publica em nome do bot sem processo rodando",
      description: [
        "The secret (`vtw_…`, generated in the panel) goes in the URL: it is the credential, so",
        "there is no bot header. Body: plain text (`curl --data \"hi\"`) or JSON",
        "`{ \"content\": \"…\" }`. Channel rules (`falar`) and the burst still",
        "apply. A disabled bot disables the webhook; rotating the gateway token does not.",
      ].join("\n"),
      security: [],
      parameters: [
        {
          name: "segredo",
          in: "path",
          required: true,
          description: "Webhook secret — shown only once, in the admin panel.",
          schema: { type: "string", pattern: "^vtw_[A-Za-z0-9_-]{20,}$" },
        },
        {
          name: "canal",
          in: "query",
          required: true,
          schema: { $ref: "#/components/schemas/CodigoDeSala" },
        },
      ],
      requestBody: {
        required: false,
        content: {
          "text/plain": {
            schema: { type: "string", maxLength: 4000 },
            example: "deploy verde",
          },
          "application/json": {
            schema: {
              type: "object",
              required: ["content"],
              properties: { content: { type: "string", maxLength: 4000 } },
            },
          },
        },
      },
      responses: {
        201: { description: "Item publicado.", content: corpoPublicado },
        400: erro("Missing `canal` or invalid body."),
        401: erro("Wrong or revoked secret, or disabled bot."),
        403: erro("The channel is not allowed for `falar`."),
        429: erro("Rate limit exceeded."),
      },
    },
  },
};
