// Bot rules: create, configure, rotate token and exchange token per session.
// Does not know WebSocket nor HTTP — receives repository, JWT and a clock, like
// account service. The gateway (phase 3) talks to this module, not the database.
import {
  CONTRACT,
  GATEWAY_VERSION,
  LIMITS,
  publicBot,
  textChannels,
  voiceChannels,
  tokenHash,
  cleanDisplayName,
  cleanIntents,
  cleanName,
  WILDCARD,
  cleanPrefix,
  botProfile,
  hasTextWildcard,
  hasVoiceWildcard,
  webhookSecret,
  newToken,
  usernameOf,
} from "./contract.js";

export class BotError extends Error {
  constructor(message, code = "validacao") {
    super(message);
    this.name = "BotError";
    this.code = code;
  }
}

/**
 * Token bucket per key: the same standard as the accounts service.
 */
function createBucket({ capacity = 1, refillMs = 60_000, now = Date.now }) {
  const buckets = new Map();
  return function consume(key) {
    const instant = now();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { fichas: capacity, em: instant };
      buckets.set(key, bucket);
    }
    const refills = Math.floor((instant - bucket.em) / refillMs);
    if (refills > 0) {
      bucket.fichas = Math.min(capacity, bucket.fichas + refills);
      bucket.em = instant;
    }
    if (bucket.fichas <= 0) return false;
    bucket.fichas -= 1;
    return true;
  };
}

/**
 * @param {object} deps
 * @param {ReturnType<import("./repository.js").createRepository>} deps.repositorio
 * @param {ReturnType<import("../accounts/jwt.js").createJwt>} deps.jwt
 * @param {(user: string) => Promise<boolean>} [deps.usuarioDeConta]
 *   who already uses this name as a login or display name (accounts)
 * @param {(code: string) => ({ code: string, name: string, type?: string } | null)} [deps.resolverSala]
 * @param {() => number} [deps.now]
 * @param {{info: Function, warning: Function}} [deps.eventos]
 * @param {() => string} [deps.ids]
 */
export function createBotService({
  repository,
  jwt,
  accountUsername = async () => false,
  resolveRoom = () => null,
  now = Date.now,
  events = { info() {}, warning() {} },
  ids = () => globalThis.crypto.randomUUID(),
  sessionSeconds = LIMITS.sessaoSegundos,
}) {
  const allowIdentify = createBucket({
    capacity: LIMITS.identifyPorMinuto,
    refillMs: 60_000,
    now,
  });

  // Who needs to know that a bot's sessions are over (the gateway, for
  // drop the connection right away). Without a listener, nothing happens.
  const closures = new Set();
  // Who needs to know that a bot's configuration has changed (the gateway, to
  // apply to open sockets). Without a listener, the change is valid next time
  // connection, as before.
  const configNotices = new Set();
  const notifyConfig = (bot) => {
    for (const notify of configNotices) {
      try {
        notify(bot);
      } catch {
        /*
 * whoever warns does not take down the service
 */
      }
    }
  };

  const closeSessions = (botId) => {
    for (const notify of closures) {
      try {
        notify(botId);
      } catch {
        /*
 * whoever warns does not take down the service
 */
      }
    }
  };

  async function requireFreeUsername(user, ownId = null) {
    if (!user)
      throw new BotError(
        "O login do bot precisa ter de 3 a 20 letras, números, ponto, hífen ou sublinhado.",
      );
    const ofBot = await repository.byUsername(user);
    if (ofBot && ofBot.id !== ownId)
      throw new BotError("Já existe um bot com esse login.", "conflito");
    if (await accountUsername(user))
      throw new BotError(
        "Esse nome já é usado por uma pessoa (login ou exibição).",
        "conflito",
      );
    return user;
  }

  /**
 * Already clean configuration: this is what the panel and API accept.
 */
  function configuration(raw, current = null) {
    const name = cleanName(raw?.nome ?? current?.nome);
    if (!name) throw new BotError("Dê um nome ao bot.");
    const displayName = cleanDisplayName(raw?.exibicao ?? current?.exibicao) || name;
    return {
      nome: name,
      exibicao: displayName,
      intents: cleanIntents(raw?.intents ?? current?.intents),
      canaisTexto: textChannels(raw?.canaisTexto ?? current?.canaisTexto),
      canaisVoz: voiceChannels(raw?.canaisVoz ?? current?.canaisVoz),
      prefix:
        (raw?.prefixo === undefined && raw?.prefix === undefined)
          ? (current?.prefix ?? null)
          : cleanPrefix(raw.prefixo ?? raw.prefix),
      webhookUrl:
        raw?.webhookUrl === undefined
          ? (current?.webhookUrl ?? null)
          : String(raw.webhookUrl ?? "").trim().slice(0, 500) || null,
    };
  }

  async function create(raw) {
    const config = configuration(raw);
    const user = await requireFreeUsername(
      usernameOf(raw?.usuario || config.exibicao),
    );
    const instant = now();
    const bot = {
      id: ids(),
      ...config,
      usuario: user,
      webhookSegredoHash: null,
      tv: 0,
      criadoEm: instant,
      atualizadoEm: null,
      ultimoUsoEm: null,
      desativadoEm: null,
    };
    await repository.insertBot(bot);
    const token = newToken();
    await repository.insertToken({
      id: ids(),
      botId: bot.id,
      hash: tokenHash(token),
      rotulo: "principal",
      criadoEm: instant,
    });
    events.info("bot", `bot criado: ${bot.usuario}`, { bot: bot.id });
    // The clear token only exists here: whoever lost, spins again.
    return { bot: publicBot(bot), token };
  }

  const list = () =>
    repository.list().then((list) => list.map(publicBot));

  async function byId(id) {
    const bot = await repository.byId(id);
    if (!bot) throw new BotError("Bot não encontrado.", "nao-encontrado");
    return bot;
  }

  async function update(id, raw) {
    const bot = await byId(id);
    const config = configuration(raw, bot);
    let user = bot.usuario;
    if (raw?.usuario !== undefined)
      user = await requireFreeUsername(usernameOf(raw.usuario), bot.id);
    await repository.updateBot(bot.id, {
      ...config,
      usuario: user,
      atualizadoEm: now(),
    });
    const publicValue = publicBot(await byId(bot.id));
    // New channels and intents are valid for those who are already connected.
    notifyConfig(publicValue);
    return publicValue;
  }

  /**
   * Image shown on the bot's card. The panel stores the file and hands the URL;
   * the service only keeps the pointer, like it does for the account avatar.
   */
  async function setAvatar(id, { avatar = null, mime = null } = {}) {
    const bot = await byId(id);
    await repository.updateBot(bot.id, {
      avatar: avatar || null,
      avatarMime: avatar ? (mime ?? null) : null,
      atualizadoEm: now(),
    });
    const publicValue = publicBot(await byId(bot.id));
    notifyConfig(publicValue);
    events.info("bot", `imagem do bot atualizada: ${bot.usuario}`, {
      bot: bot.id,
    });
    return publicValue;
  }

  async function disable(id, disabled) {
    const bot = await byId(id);
    await repository.updateBot(bot.id, {
      desativadoEm: disabled ? now() : null,
      // Deactivating drops the sessions: there is no point in staying connected.
      ...(disabled ? { tv: bot.tv + 1 } : {}),
      atualizadoEm: now(),
    });
    if (disabled) {
      await repository.revokeBotTokens(bot.id, now());
      closeSessions(bot.id);
    }
    events.info(
      "bot",
      `bot ${disabled ? "desativado" : "reativado"}: ${bot.usuario}`,
      { bot: bot.id },
    );
    return publicBot(await byId(bot.id));
  }

  /** New token, and the old ones drop immediately (`tv` goes up). */
  async function rotateToken(id) {
    const bot = await byId(id);
    const instant = now();
    await repository.revokeBotTokens(bot.id, instant);
    const token = newToken();
    await repository.insertToken({
      id: ids(),
      botId: bot.id,
      hash: tokenHash(token),
      rotulo: "principal",
      criadoEm: instant,
    });
    await repository.updateBot(bot.id, {
      tv: bot.tv + 1,
      atualizadoEm: instant,
    });
    closeSessions(bot.id);
    events.info("bot", `token girado: ${bot.usuario}`, { bot: bot.id });
    return { bot: publicBot(await byId(bot.id)), token };
  }

  async function revokeTokens(id) {
    const bot = await byId(id);
    await repository.revokeBotTokens(bot.id, now());
    await repository.updateBot(bot.id, {
      tv: bot.tv + 1,
      atualizadoEm: now(),
    });
    closeSessions(bot.id);
    events.warning("bot", `tokens revogados: ${bot.usuario}`, { bot: bot.id });
    return publicBot(await byId(bot.id));
  }

  async function remove(id) {
    const bot = await byId(id);
    await repository.removeBotTokens(bot.id);
    await repository.removeBot(bot.id);
    closeSessions(bot.id);
    events.info("bot", `bot apagado: ${bot.usuario}`, { bot: bot.id });
    return { id: bot.id };
  }

  /**
   * Clear token → bot, without opening a session. This is what discovery
   * (`GET /api/bots/gateway`) needs: to know who it is, without using up an attempt.
   */
  async function botByToken(token) {
    const log = await repository.tokenByHash(tokenHash(token));
    if (!log || log.revogadoEm)
      throw new BotError("Token de bot inválido ou revogado.", "credencial");
    const bot = await repository.byId(log.botId);
    if (!bot || bot.desativadoEm)
      throw new BotError("Este bot está desativado.", "credencial");
    await repository.touchUsage(bot.id, now());
    return bot;
  }

  /**
   * Clear token → short session. Limits starts per bot, so a leaked token
   * does not become a brute-force entry point.
   */
  async function changeToken(token, { ip } = {}) {
    const log = await repository.tokenByHash(tokenHash(token));
    if (!log || log.revogadoEm)
      throw new BotError("Token de bot inválido ou revogado.", "credencial");
    const bot = await repository.byId(log.botId);
    if (!bot || bot.desativadoEm)
      throw new BotError("Este bot está desativado.", "credencial");
    if (!allowIdentify(log.botId))
      throw new BotError(
        "Muitas partidas seguidas; espere um minuto.",
        "limite",
      );
    const instant = now();
    await repository.touchTokenUsage(log.id, instant);
    await repository.touchUsage(bot.id, instant);
    const ttlMs = sessionSeconds * 1000;
    const session = await jwt.signBot({ botId: bot.id, tv: bot.tv, ttlMs });
    events.info("bot", `session opened: ${bot.usuario}`, { bot: bot.id, ip });
    return { sessao: session, expiraEm: instant + ttlMs, bot: publicBot(bot) };
  }

  /**
   * Incoming webhook: the secret acts as a credential, so it is generated here and
   * shown once. Storing the hash is what prevents a database leak
   * from becoming write access to chat.
   */
  async function createWebhook(id) {
    const bot = await byId(id);
    const secret = webhookSecret();
    await repository.updateBot(bot.id, {
      webhookSegredoHash: tokenHash(secret),
      atualizadoEm: now(),
    });
    events.info("bot", `webhook criado: ${bot.usuario}`, { bot: bot.id });
    return {
      bot: publicBot(await byId(bot.id)),
      segredo: secret,
      // Relative path: whoever builds the URL knows the public address.
      caminho: `/api/bots/webhook/${secret}`,
    };
  }

  async function removeWebhook(id) {
    const bot = await byId(id);
    await repository.updateBot(bot.id, {
      webhookSegredoHash: null,
      atualizadoEm: now(),
    });
    events.warning("bot", `webhook removido: ${bot.usuario}`, { bot: bot.id });
    return publicBot(await byId(bot.id));
  }

  /** Secret → bot. A deactivated bot's webhook is not valid. */
  async function botByWebhook(secret) {
    const bot = await repository.byWebhook(tokenHash(secret));
    if (!bot || bot.desativadoEm)
      throw new BotError("Webhook inválido ou revogado.", "credencial");
    return bot;
  }

  /** Session (JWT) → bot. A different `tv` means the session is over. */
  async function authenticate(session) {
    let payload;
    try {
      payload = await jwt.verifyBot(session);
    } catch {
      // The caller distinguishes "rotate the token" (4002 on the gateway) from "token
      // refused" (4001). Hence the dedicated code.
      throw new BotError(
        "Sessão expirada. Troque o token de novo.",
        "sessao-invalida",
      );
    }
    const bot = await repository.byId(payload.sub);
    if (!bot || bot.desativadoEm)
      throw new BotError("Este bot está desativado.", "credencial");
    if (Number(bot.tv) !== Number(payload.tv ?? 0))
      throw new BotError(
        "Sessão encerrada (o token foi girado). Troque o token de novo.",
        "sessao-encerrada",
      );
    return bot;
  }

  /** Discovery: everything the SDK needs to operate this bot. */
  function discover(bot, { origem: origin, iceServers = [], salas: rooms = [] } = {}) {
    const channelName = (code) =>
      resolveRoom(code)?.name ??
      rooms.find((room) => room.code === code)?.name ??
      code;

    // With a wildcard, discovery lists the channels that exist **now** and keeps
    // the `*` at the end: it is what applies to rooms created later. Without this, the
    // bot program would not know where it can speak or which prefix to use.
    const wildcardText = (bot.canaisTexto ?? []).find(
      (channel) => channel.code === WILDCARD,
    );
    const canaisTexto = (bot.canaisTexto ?? []).map((channel) => ({
      code: channel.code,
      nome: channelName(channel.code),
      escutar: channel.escutar,
      falar: channel.falar,
      // English canonical name; `prefixo` remains for the previous contract.
      prefix: channel.prefix ?? channel.prefixo ?? null,
      prefixo: channel.prefix ?? channel.prefixo ?? null,
    }));
    if (hasTextWildcard(bot) && wildcardText) {
      const existing = rooms
        .filter((room) => room.tipo === "texto")
        .filter((room) => !canaisTexto.some((channel) => channel.code === room.code))
        .map((room) => ({
          code: room.code,
          nome: room.name,
          escutar: wildcardText.escutar,
          falar: wildcardText.falar,
          prefix: wildcardText.prefix ?? null,
          prefixo: wildcardText.prefix ?? null,
        }));
      // Before `*`, so the wildcard stays at the end of the list.
      const position = canaisTexto.findIndex((channel) => channel.code === WILDCARD);
      canaisTexto.splice(position < 0 ? canaisTexto.length : position, 0, ...existing);
    }

    const canaisVoz = (bot.canaisVoz ?? []).map((code) => ({
      code,
      nome: channelName(code),
    }));
    if (hasVoiceWildcard(bot)) {
      const existing = [];
      for (const room of rooms) {
        if (room.tipo === "texto") continue;
        if (canaisVoz.some((channel) => channel.code === room.code)) continue;
        existing.push({ code: room.code, nome: room.name });
      }
      // The wildcard stays at the end, as in text.
      const position = canaisVoz.findIndex((channel) => channel.code === WILDCARD);
      canaisVoz.splice(position < 0 ? canaisVoz.length : position, 0, ...existing);
    }

    return {
      contrato: CONTRACT,
      bot: { id: bot.id, usuario: bot.usuario, exibicao: bot.exibicao },
      gateway: {
        versao: GATEWAY_VERSION,
        url: `${origin}/bots/gateway`,
        heartbeatMs: 30_000,
      },
      canais: { texto: canaisTexto, voz: canaisVoz },
      intents: [...(bot.intents ?? [])],
      iceServers,
      limites: {
        mensagensPorMinuto: LIMITS.mensagensPorMinuto,
        identifyPorMinuto: LIMITS.identifyPorMinuto,
        sessaoSegundos: sessionSeconds,
      },
    };
  }

  return {
    create: create,
    list: list,
    byId: byId,
    update: update,
    setAvatar: setAvatar,
    disable: disable,
    rotateToken: rotateToken,
    revokeTokens: revokeTokens,
    remove: remove,
    createWebhook: createWebhook,
    removeWebhook: removeWebhook,
    botByWebhook: botByWebhook,
    botByToken: botByToken,
    changeToken: changeToken,
    authenticate: authenticate,
    discover: discover,
    botProfile,

    /** Notifies when a bot's configuration changes; returns how to cancel. */
    onConfigChange(notify) {
      configNotices.add(notify);
      return () => configNotices.delete(notify);
    },

    /** Notifies when a bot's sessions end; returns how to cancel. */
    onSessionClose(notify) {
      closures.add(notify);
      return () => closures.delete(notify);
    },
  };
}
