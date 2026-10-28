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
  401: erro("Token/sessão recusado (ou bot desativado)."),
  403: erro("O bot não pode fazer isso neste canal."),
  429: erro("Passou do limite de requisições."),
};

const parametroDoCanal = {
  name: "code",
  in: "path",
  required: true,
  description: "Código do canal.",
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
          "Corpo **cru** com o áudio (ou qualquer arquivo). O tipo real vem no " +
          "`Content-Type`; `X-Vertice-Nome` dá o nome e `X-Vertice-Tipo: voz` faz " +
          "o item aparecer como mensagem de voz.",
      },
    },
    "application/octet-stream": {
      schema: {
        type: "string",
        format: "binary",
        description: "Arquivo sem tipo conhecido — vira anexo comum.",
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
      tags: ["Descoberta"],
      operationId: "descobrir",
      summary: "Descobre o contrato, os canais e os limites",
      description:
        "Tudo o que o programa precisa para operar: identidade, URL do gateway, " +
        "canais liberados (já com o curinga resolvido), intents, ICE para a voz e " +
        "limites. Não abre sessão: é o primeiro pedido de um bot.",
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
      tags: ["Sessão"],
      operationId: "abrirSessao",
      summary: "Troca o token por uma sessão de 15 minutos",
      description:
        "Só aceita `Authorization: Bot vtb_…` (uma sessão não abre outra sessão). " +
        "Limite de 1 partida por minuto por bot; use `resume` no gateway em vez de " +
        "pedir sessão a cada reconexão.",
      security: [{ tokenDoBot: [] }],
      responses: {
        200: {
          description: "Sessão curta.",
          content: json({ $ref: "#/components/schemas/SessaoAberta" }),
        },
        ...respostasComuns,
      },
    },
  },
  "/api/bots/me": {
    get: {
      tags: ["Descoberta"],
      operationId: "eu",
      summary: "Identidade e configuração resolvidas (diagnóstico)",
      description: "Aceita token ou sessão; devolve a descoberta mais `configuracao`.",
      responses: {
        200: {
          description: "Descoberta + configuração.",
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
      tags: ["Mensagens"],
      operationId: "historico",
      summary: "Histórico do canal (100 por página)",
      description: "Exige o canal com `escutar`; o curinga vale aqui.",
      parameters: [
        {
          name: "antesDe",
          in: "query",
          required: false,
          description: "Epoch em ms: traz o que é anterior a este item.",
          schema: { type: "integer" },
        },
      ],
      responses: {
        200: {
          description: "Página do histórico.",
          content: json({ $ref: "#/components/schemas/Historico" }),
        },
        ...respostasComuns,
      },
    },
    post: {
      tags: ["Mensagens"],
      operationId: "publicar",
      summary: "Publica texto ou arquivo/áudio no canal",
      description: [
        "Dois corpos na mesma rota, escolhidos pelo `Content-Type`:",
        "",
        "- `application/json` com `{ \"content\": \"…\" }` → mensagem de texto;",
        "- qualquer outro tipo → o corpo **cru** é gravado como arquivo. Para",
        "  mensagem de voz, mande `X-Vertice-Nome` e `X-Vertice-Tipo: voz`.",
        "",
        "Exige o canal com `falar`. A rajada é de 30 mensagens por minuto.",
      ].join("\n"),
      parameters: [
        {
          name: "X-Vertice-Nome",
          in: "header",
          required: false,
          description: "Nome do arquivo (só para corpo cru).",
          schema: { type: "string", example: "recado.wav" },
        },
        {
          name: "X-Vertice-Tipo",
          in: "header",
          required: false,
          description: "`voz` marca o item como mensagem de voz.",
          schema: { type: "string", enum: ["voz", "arquivo"] },
        },
      ],
      requestBody: corpoDeMensagem,
      responses: {
        201: { description: "Item publicado.", content: corpoPublicado },
        413: erro("Arquivo maior que o limite do chat (`VERTICE_CHAT_MAX_MB`)."),
        ...respostasComuns,
      },
    },
  },
  "/api/bots/messages/{id}": {
    delete: {
      tags: ["Mensagens"],
      operationId: "apagar",
      summary: "Apaga uma mensagem do próprio bot",
      parameters: [
        { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        {
          name: "canal",
          in: "query",
          required: true,
          description: "Canal onde a mensagem está.",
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
        "O segredo (`vtw_…`, gerado no painel) vai na URL: é a credencial, então",
        "não há header de bot. Corpo texto puro (`curl --data \"oi\"`) ou JSON",
        "`{ \"content\": \"…\" }`. As regras do canal (`falar`) e a rajada continuam",
        "valendo. Bot desativado derruba o webhook; girar o token do gateway não.",
      ].join("\n"),
      security: [],
      parameters: [
        {
          name: "segredo",
          in: "path",
          required: true,
          description: "Segredo do webhook — só aparece uma vez, no painel.",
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
        400: erro("Sem `canal` ou corpo inválido."),
        401: erro("Segredo errado, revogado ou bot desativado."),
        403: erro("O canal não está liberado para `falar`."),
        429: erro("Passou do limite de requisições."),
      },
    },
  },
};
