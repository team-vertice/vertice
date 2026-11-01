// Bots' HTTP routes. They only talk to the service (which talks to the repository) and
// return JSON; nothing here knows WebSocket.
import { LIMITS, publicBot, channelToSpeak, channelToListen, cleanCode, botProfile } from "./contract.js";
import { BotError } from "./service.js";
import { withEnglishAliases } from "./contract-english.js";

const STATUS = {
  validacao: 400,
  credencial: 401,
  permissao: 403,
  "nao-encontrado": 404,
  conflito: 409,
  grande: 413,
  limite: 429,
};

const json = (response, status, body) => {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(withEnglishAliases(body)));
  // The caller returns true: this is how the server knows that the route responded
  // (and does not try to serve the index of SPA above).
  return true;
};

/**
 * Body JSON with roof: bot message is small; multipart is another route.
 */
async function readJson(request, limit = 64 * 1024) {
  const parts = [];
  let total = 0;
  for await (const part of request) {
    total += part.length;
    if (total > limit) throw new BotError("Corpo grande demais.", "validacao");
    parts.push(part);
  }
  if (!parts.length) return {};
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new BotError("Corpo inválido: mande JSON.", "validacao");
  }
}

/**
 * `Authorization: Bot <token>` or `Bearer <sessão>`.
 */
function requestCredential(request) {
  const [kind, value] = String(request.headers.authorization ?? "").split(" ");
  if (!value) return null;
  if (kind === "Bot") return { tipo: "token", valor: value.trim() };
  if (kind === "Bearer") return { tipo: "sessao", valor: value.trim() };
  return null;
}

/**
 * WebSocket origin from the request itself (behind proxy or not).
 */
function gatewayOrigin(request) {
  const forwarded = String(request.headers["x-forwarded-proto"] ?? "")
    .split(",")[0]
    .trim();
  const safe = forwarded ? forwarded === "https" : Boolean(request.socket?.encrypted);
  const host = String(request.headers.host ?? "localhost");
  return `${safe ? "wss" : "ws"}://${host}`;
}

/**
 * Raw body with ceiling, used by the webhook when it is not JSON.
 */
async function readText(request, limit = 32 * 1024) {
  const parts = [];
  let total = 0;
  for await (const part of request) {
    total += part.length;
    if (total > limit) throw new BotError("Corpo grande demais.", "grande");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

export function createRoutes({ service, chat = null, rooms = () => [], iceServers = () => [], log }) {
  // Burst by bot, at API: the gateway has its own, and a bot can use both
  // paths at the same time.
  const bursts = new Map();
  function withinBurst(botId, now = Date.now) {
    const instant = now();
    const current = bursts.get(botId) ?? { fichas: LIMITS.mensagensPorMinuto, em: instant };
    current.fichas = Math.min(
      LIMITS.mensagensPorMinuto,
      current.fichas + (instant - current.em) / 60_000,
    );
    current.em = instant;
    bursts.set(botId, current);
    if (current.fichas < 1) return false;
    current.fichas -= 1;
    return true;
  }

  /**
 * The socket that the chat sees. `send` goes nowhere: on a call
 * HTTP the chat refusal (which arrives by `chat:erro`) becomes the body of the response.
 */
  function botSocket(bot, refusals) {
    return {
      id: `bot:${bot.id}`,
      name: bot.exibicao || bot.usuario,
      conta: botProfile(bot),
      bot: true,
      send: (message) => {
        // `send` of the server already serializes; Here what matters is the error.
        let item = message;
        if (typeof message === "string") {
          try {
            item = JSON.parse(message);
          } catch {
            return;
          }
        }
        if (item?.type === "chat:erro") refusals.push(String(item.message ?? ""));
      },
    };
  }

  async function botFromRequest(request) {
    const credential = requestCredential(request);
    if (!credential)
      throw new BotError(
        "Mande `Authorization: Bot <token>` (ou Bearer <sessão>).",
        "credencial",
      );
    return credential.tipo === "token"
      ? service.botByToken(credential.valor)
      : service.authenticate(credential.valor);
  }

  return async function onHttp(request, response) {
    const url = new URL(request.url, "http://local");
    if (!url.pathname.startsWith("/api/bots")) return false;
    try {
      // Discovery: everything SDK needs, from the token.
      if (request.method === "GET" && url.pathname === "/api/bots/gateway") {
        const bot = await botFromRequest(request);
        return json(
          response,
          200,
          service.discover(bot, {
            origem: gatewayOrigin(request),
            iceServers: await iceServers(),
            salas: rooms(),
          }),
        );
      }

      // Token exchange for a short session (only with the token: a session does not generate
      // a session, or it would renew itself forever).
      if (request.method === "POST" && url.pathname === "/api/bots/session") {
        const credential = requestCredential(request);
        if (credential?.tipo !== "token")
          throw new BotError(
            "Mande o token do bot para abrir uma sessão.",
            "credencial",
          );
        const { sessao: session, expiraEm: expiresAt, bot } = await service.changeToken(
          credential.valor,
          { ip: request.socket?.remoteAddress },
        );
        return json(response, 200, {
          sessao: session,
          expiraEm: expiresAt,
          bot,
          gateway: {
            versao: 1,
            url: `${gatewayOrigin(request)}/bots/gateway`,
            heartbeatMs: 30_000,
          },
        });
      }

      // Identity and resolved channels (diagnostic).
      if (request.method === "GET" && url.pathname === "/api/bots/me") {
        const bot = await botFromRequest(request);
        return json(response, 200, {
          ...service.discover(bot, {
            origem: gatewayOrigin(request),
            iceServers: [],
            salas: rooms(),
          }),
          limites: { ...LIMITS, sessaoSegundos: LIMITS.sessaoSegundos },
          configuracao: publicBot(bot),
        });
      }

      // ---- messages: the same chat rules, with the bot's channel scope
      const messagesChannel = /^\/api\/bots\/channels\/([A-Za-z0-9_-]{1,8})\/messages$/.exec(
        url.pathname,
      );
      if (messagesChannel && (request.method === "GET" || request.method === "POST")) {
        const bot = await botFromRequest(request);
        const code = cleanCode(messagesChannel[1]);
        if (!code) throw new BotError("Canal inválido.", "validacao");
        if (!chat) throw new BotError("O chat está desligado.", "estado");
        const refusals = [];
        const socket = botSocket(bot, refusals);

        if (request.method === "GET") {
          if (!channelToListen(bot, code))
            throw new BotError(
              `O bot não pode ler ${code}.`,
              "permissao",
            );
          const before =
            Number(url.searchParams.get("antesDe")) || null;
          const history = await chat.historyOf(socket, code, { antesDe: before });
          if (history.erro)
            throw new BotError(history.erro, "permissao");
          return json(response, 200, history);
        }

        if (!channelToSpeak(bot, code))
          throw new BotError(`O bot não pode escrever em ${code}.`, "permissao");
        if (!withinBurst(bot.id))
          throw new BotError("Muitas mensagens seguidas.", "limite");

        // Two bodies on the same route: JSON is text; any other type is
        // a file/audio going raw to storage (as in chat upload).
        const contentType = String(request.headers["content-type"] ?? "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        if (contentType && contentType !== "application/json") {
          const result = await chat.uploadFileTo(socket, code, {
            fluxo: request,
            nome: String(request.headers["x-vertice-nome"] ?? "arquivo"),
            mime: contentType,
            tipo:
              String(request.headers["x-vertice-tipo"] ?? "").toLowerCase() === "voz"
                ? "voz"
                : "arquivo",
          });
          if (result.erro)
            throw new BotError(
              result.erro,
              result.status === 413
                ? "grande"
                : result.status === 404
                  ? "nao-encontrado"
                  : "permissao",
            );
          return json(response, 201, {
            mensagem: { ...result.mensagem, sala: code },
          });
        }

        const body = await readJson(request);
        const text = body?.content ?? body?.texto ?? "";
        const message = await chat.sendTextTo(socket, code, text);
        if (!message)
          throw new BotError(
            refusals[0] ?? "O chat recusou a mensagem.",
            "permissao",
          );
        return json(response, 201, { mensagem: { ...message, sala: code } });
      }

      const oneMessage = /^\/api\/bots\/messages\/([\w-]+)$/.exec(url.pathname);
      if (oneMessage && request.method === "DELETE") {
        const bot = await botFromRequest(request);
        if (!chat) throw new BotError("O chat está desligado.", "estado");
        const code = cleanCode(url.searchParams.get("canal"));
        if (!code) throw new BotError("Diga o channel (?channel=MURAL).", "validacao");
        const refusals = [];
        const deleted = await chat.deleteIn(
          botSocket(bot, refusals),
          code,
          oneMessage[1],
        );
        if (!deleted)
          throw new BotError(refusals[0] ?? "Não encontrei a mensagem.", "permissao");
        response.writeHead(204);
        response.end();
        return true;
      }

      // ---- incoming webhook: the secret in the URL is the credential
      const webhook = /^\/api\/bots\/webhook\/([A-Za-z0-9_-]{20,})$/.exec(
        url.pathname,
      );
      if (webhook && request.method === "POST") {
        const bot = await service.botByWebhook(webhook[1]);
        if (!chat) throw new BotError("O chat está desligado.", "estado");
        const code = cleanCode(url.searchParams.get("canal"));
        if (!code)
          throw new BotError("Diga o channel (?channel=MURAL).", "validacao");
        if (!channelToSpeak(bot, code))
          throw new BotError(`O bot não pode escrever em ${code}.`, "permissao");
        if (!withinBurst(bot.id))
          throw new BotError("Muitas mensagens seguidas.", "limite");

        const kind = String(request.headers["content-type"] ?? "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        // JSON (`{ content }`) or plain text, so a `curl --data` is enough.
        const text =
          kind === "application/json"
            ? (await readJson(request))?.content ?? ""
            : await readText(request);

        const refusals = [];
        const message = await chat.sendTextTo(
          botSocket(bot, refusals),
          code,
          text,
        );
        if (!message)
          throw new BotError(refusals[0] ?? "O chat recusou a mensagem.", "permissao");
        return json(response, 201, { mensagem: { ...message, sala: code } });
      }

      return json(response, 404, { erro: "Não encontrado." });
    } catch (cause) {
      const known = cause instanceof BotError;
      if (!known) log?.erro?.("bot", `api: ${cause.message}`);
      return json(
        response,
        known ? STATUS[cause.code] ?? 400 : 500,
        {
          erro: known ? cause.message : "Não consegui concluir; tente de novo.",
          ...(known ? { codigo: cause.code } : {}),
        },
      );
    }
  };
}
