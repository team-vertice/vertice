// Bot gateway: one WebSocket per bot, identified by the short session.
// Envelope `{ op, t, d, s }` — the same design everywhere (hello, identify,
// dispatch, heartbeat, resume), so SDK does not need special cases.
//
// The bot does not have a parallel path in the chat: it is a virtual socket with
// synthetic profile, then the room, channel and mention rules are those
// same as anyone else.
import { normalizeAction, toEnglish } from "./contract-english.js";
import { randomUUID } from "node:crypto";
import { NOOP_LOG } from "../logger.js";

import { WebSocketServer } from "ws";

import {
  WILDCARD,
  LIMITS,
  botChannel,
  channelToSpeak,
  cleanButtons,
  cleanCode,
  cleanCommands,
  mentionsBot,
  passesPrefix,
  canJoinVoice,
  hasTextWildcard,
  botProfile,
} from "./contract.js";

export const GATEWAY_PATH = "/bots/gateway";

const OPEN = 1;
const EVENT_BUFFER = 200;
const HEARTBEAT_INTERVAL = 30_000;
const NO_SIGNAL_FOR = 90_000;
// Bot blast: the same ceiling that discovery announces.
const MESSAGES = { capacity: LIMITS.mensagensPorMinuto, refillMs: 60_000 };

/**
 * All clickable bot actions: icon items and actions within
 * text items (which carry the card text along with it, so the event can say where
 * the click came).
 */
const buttonActions = (buttons) =>
  (buttons ?? []).flatMap((item) =>
    item.actions
      ? Object.values(item.actions).map((action) => ({ ...action, texto: item.texto }))
      : [item],
  );

/**
 * Closing codes that SDK understands (are in the contract).
 */
export const CLOSE_CODES = {
  novaConexao: 4000,
  tokenInvalido: 4001,
  sessaoExpirada: 4002,
  intentNaoPermitida: 4003,
  jaIdentificado: 4005,
  sessaoEncerrada: 4009,
};

function bucket({ capacity, refillMs }, now) {
  let tokens = capacity;
  let at = now();
  return function consume() {
    const instant = now();
    tokens = Math.min(capacity, tokens + (instant - at) / refillMs);
    at = instant;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

/**
 * @param {object} deps
 * @param {object} deps.service `createBotService` (authenticate, discover…)
 * @param {object|null} [deps.chat] chat module (observe/enviarTextoEm)
 * @param {object|null} [deps.voz] voice port: `entrar`, `sair`, `enviarPara`
 * @param {(socket: object, code: string) => boolean} [deps.canAccess]
 *   Does the room still have access? (checked at each event, not just at registration)
 * @param {() => object[]} [deps.rooms] existing rooms (for wildcard `*`)
 * @param {() => Promise<object[]>} [deps.iceServers] ICE to `ready`
 * @param {object} [deps.log]
 * @param {() => number} [deps.now]
 */
export function createGateway({
  service,
  chat = null,
  voice = null,
  canAccess = () => true,
  rooms = () => [],
  iceServers = async () => [],
  onPresence = () => {},
  log = NOOP_LOG,
  now = Date.now,
}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });
  /**
 * botId → { seq, events, state }: sequence and replay per bot, not per socket.
 */
  const byBot = new Map();
  // member id (`bot:<id>`) → connection: this is where the signaling of
  // clients finds the bot, which does not live in the server's socket map.
  const bySocket = new Map();
  const states = new Set();

  function send(state, op, t, d) {
    if (state.ws.readyState !== OPEN) return;
    if (op !== 0) {
      state.ws.send(JSON.stringify({ op, d: toEnglish(d) }));
      return;
    }
    const owner = state.botId ? byBot.get(state.botId) : null;
    if (!owner) return;
    const envelope = { op, t, d: toEnglish(d), s: ++owner.seq };
    owner.events.push(envelope);
    if (owner.events.length > EVENT_BUFFER) owner.events.shift();
    state.ws.send(JSON.stringify(envelope));
  }

  const error = (state, message, code = "action") =>
    send(state, 0, "error", { codigo: code, mensagem: message });

  function close(state, code, reason) {
    try {
      state.ws.close(code, reason);
    } catch {
      state.ws.terminate();
    }
  }

  /**
 * Channels this bot subscribes to read. Without the wildcard it is the panel
 * list; with `*`, every room that currently exists — text rooms and the chat
 * of voice rooms alike.
 */
  function channelsToListen(state) {
    const list = state.bot?.canaisTexto ?? [];
    const codes = new Set(
      list.filter((channel) => channel.code !== WILDCARD && channel.escutar).map((channel) => channel.code),
    );
    const wildcard = list.find((channel) => channel.code === WILDCARD);
    if (wildcard?.escutar)
      for (const room of rooms()) codes.add(room.code);
    return [...codes];
  }

  /**
 * (Re)subscribes the connection to the channels it can read.
 */
  function subscribeToChannels(state) {
    if (!chat) return [];
    return chat.watch(state.socket, channelsToListen(state));
  }

  /**
 * The socket that chat and rooms see: name, synthetic profile and `send`.
 */
  function virtualSocket(state) {
    return {
      id: `bot:${state.bot.id}`,
      name: state.bot.exibicao || state.bot.usuario,
      conta: botProfile(state.bot),
      bot: true,
      // The server only delivers to those who are "open" (`send` checks this). The bot
      // is: his connection is the gateway's WebSocket, not this object.
      readyState: OPEN,
      send: (message) => onChat(state, message),
    };
  }

  /** What chat sends to the bot becomes a gateway event (nothing more). */
  function onChat(state, raw) {
    // The server delivers already serialized (`send` does the JSON); the virtual socket
    // receives the text and unwraps it here.
    let message = raw;
    if (typeof raw === "string") {
      try {
        message = JSON.parse(raw);
      } catch {
        return;
      }
    }
    if (!state.bot || message?.type === undefined) return;
    const room = message.room ? cleanCode(message.room) : null;
    // Chat subscription is done in `identify`, but **access** is checked on
    // every event: removing the room from the bot in the panel (or closing @all) must take effect
    // immediately, not only on the next connection.
    if (room && !canAccess(state.socket, room)) return;

    // ---- voice: the server relays what peers send; no MESSAGES here
    if (message.type === "signal") {
      send(state, 0, "voice.signal", {
        de: message.from,
        signal: message.signal,
      });
      return;
    }
    if (message.type === "peer-joined") {
      const peer = message.peer ?? {};
      send(state, 0, "voice.peer.joined", {
        id: peer.id,
        nome: peer.name,
        bot: Boolean(peer.bot),
      });
      return;
    }
    if (message.type === "peer-left") {
      send(state, 0, "voice.peer.left", { id: message.id });
      return;
    }

    if (message.type === "chat:error") {
      error(state, String(message.message ?? "O chat recusou."), "chat");
      return;
    }
    if (!state.intents.includes("MESSAGES")) return;
    if (message.type === "chat:message") {
      const channel = room ? botChannel(state.bot, room) : null;
      // `escutar` is the hard filter: outside it the bot does not even know the room exists.
      if (!channel || !channel.escutar) return;
      const item = message.message ?? {};
      const text = item.messageText ?? "";
      // The bot does not mention itself: writing "@myself" in the reply is not being called.
      const called =
        !(item.authorIsBot && item.authorId === state.bot.id) &&
        mentionsBot(state.bot, text);
      const ofPrefix = passesPrefix(channel, text);
      // A channel with a prefix only delivers what starts with it — but `@bot`
      // crosses that: that is how you call the bot in a command room.
      if (!ofPrefix && !called) return;
      const data = {
        id: item.id,
        sala: room,
        autor: item.author,
        autorId: item.authorId ?? null,
        autorBot: Boolean(item.authorIsBot),
        // Where the author is in voice right now (null = outside). Without this, the bot
        // would have to ask before replying "I will join your room".
        autorVoz: voice?.whereIs?.({
          contaId: item.authorId ?? null,
          nome: item.author ?? null,
        }) ?? null,
        tipo: item.kind,
        texto: item.messageText ?? null,
        criadaEm: item.createdAt,
        fixadaEm: item.pinnedAt ?? null,
        arquivo: item.attachment ?? null,
        previa: item.preview ?? null,
      };
      if (ofPrefix) send(state, 0, "message.created", data);
      if (called) send(state, 0, "mention", data);
      return;
    }
    if (message.type === "chat:deleted") {
      const channel = room ? botChannel(state.bot, room) : null;
      if (!channel || !channel.escutar) return;
      send(state, 0, "message.deleted", {
        id: message.message?.id,
        sala: room,
      });
      return;
    }
    if (message.type === "chat:removed") {
      const channel = room ? botChannel(state.bot, room) : null;
      if (!channel || !channel.escutar) return;
      for (const id of message.ids ?? [])
        send(state, 0, "message.deleted", { id, sala: room });
    }
  }

  async function identify(state, data) {
    data = normalizeAction(data);
    if (state.bot) {
      close(state, CLOSE_CODES.jaIdentificado, "identify repetido");
      return;
    }
    let bot;
    try {
      bot = await service.authenticate(String(data?.sessao ?? ""));
    } catch (failure) {
      const code =
        failure.code === "sessao-encerrada"
          ? CLOSE_CODES.sessaoEncerrada
          : failure.code === "sessao-invalida"
            ? CLOSE_CODES.sessaoExpirada
            : CLOSE_CODES.tokenInvalido;
      log.warning("bot", `identify recusado: ${failure.message}`);
      close(state, code, failure.message);
      return;
    }
    if (state.ws.readyState !== OPEN) return;

    const requested = Array.isArray(data?.intents)
      ? data.intents.filter((intent) => typeof intent === "string")
      : [];
    const forbidden = requested.find((intent) => !bot.intents.includes(intent));
    if (forbidden) {
      close(
        state,
        CLOSE_CODES.intentNaoPermitida,
        `intent not allowed: ${forbidden}`,
      );
      return;
    }

    // One connection per bot: the old one drops (the process restarted, for example).
    const previous = byBot.get(bot.id)?.connection;
    if (previous && previous !== state) {
      previous.bot = null;
      close(previous, CLOSE_CODES.novaConexao, "outra conexão assumiu");
    }

    state.bot = bot;
    state.botId = bot.id;
    state.sessao = String(data.sessao);
    state.intents = requested.length ? requested : [...bot.intents];
    state.channels = new Map(
      (bot.canaisTexto ?? []).map((channel) => [channel.code, channel]),
    );
    state.commands = cleanCommands(data?.comandos);
    state.botoes = cleanButtons(data?.botoes);
    state.socket = virtualSocket(state);
    state.rajada = bucket(MESSAGES, now);
    bySocket.set(state.socket.id, state);

    const owner = byBot.get(bot.id) ?? { seq: 0, events: [], connection: null };
    owner.connection = state;
    byBot.set(bot.id, owner);

    // Listens to the channels it is allowed to; chat decides which exist and grant access.
    const listening = subscribeToChannels(state);

    send(state, 0, "ready", {
      bot: { id: bot.id, usuario: bot.usuario, exibicao: bot.exibicao },
      channels: {
        texto: [...state.channels.values()].map((channel) => ({ ...channel })),
        voz: [...(bot.canaisVoz ?? [])],
      },
      intents: state.intents,
      ouvindo: listening,
      comandos: state.commands,
      botoes: state.botoes,
      iceServers: await iceServers(),
      sessao: state.sessao,
    });
    log.info("bot", `conectado: ${bot.usuario}`, {
      bot: bot.id,
      channels: listening,
    });
    onPresence();
  }

  /** Resume: same session, same connection. Replays what came after `seq`. */
  async function resume(state, data) {
    data = normalizeAction(data);
    if (!state.bot) return identify(state, data);
    try {
      await service.authenticate(String(data?.sessao ?? state.sessao));
    } catch (failure) {
      const code =
        failure.code === "sessao-encerrada"
          ? CLOSE_CODES.sessaoEncerrada
          : CLOSE_CODES.sessaoExpirada;
      close(state, code, failure.message);
      return;
    }
    if (Array.isArray(data?.commands))
      state.commands = cleanCommands(data.comandos);
    if (Array.isArray(data?.botoes)) state.botoes = cleanButtons(data.botoes);
    const since = Number(data?.seq) || 0;
    const owner = byBot.get(state.botId);
    if (!owner || since <= 0) {
      send(state, 0, "ready", {
        bot: {
          id: state.bot.id,
          usuario: state.bot.usuario,
          exibicao: state.bot.exibicao,
        },
        channels: {
          texto: [...state.channels.values()].map((channel) => ({ ...channel })),
          voz: [...(state.bot.canaisVoz ?? [])],
        },
        intents: state.intents,
        ouvindo: [...state.channels.values()]
          .filter((channel) => channel.escutar)
          .map((channel) => channel.code),
        iceServers: await iceServers(),
        sessao: state.sessao,
      });
      return;
    }
    for (const event of owner.events)
      if (event.s > since && state.ws.readyState === OPEN)
        state.ws.send(JSON.stringify(event));
  }

  /**
   * Join voice: the server puts the bot in the room as one more mesh peer and
   * returns who is already there. The audio itself never passes through here.
   */
  async function joinVoice(state, data) {
    if (!voice) {
      error(state, "A voz não está ligada neste servidor.", "voz");
      return { ok: false, erro: "A voz não está ligada neste servidor." };
    }
    const code = cleanCode(data?.code);
    if (!code) {
      error(state, "Diga o canal de voz (`code`).", "canal");
      return { ok: false, erro: "Diga o canal de voz (`code`)." };
    }
    if (!canJoinVoice(state.bot, code)) {
      error(state, `O bot não pode entrar em ${code}.`, "canal");
      return { ok: false, erro: `O bot não pode entrar em ${code}.` };
    }
    if (state.voz) await voice.leave(state.socket);
    state.voz = null;
    const result = await voice.join(state.socket, code);
    if (result?.erro) {
      error(state, result.erro, "voz");
      return { ok: false, erro: result.erro };
    }
    state.voz = code;
    send(state, 0, "voice.joined", {
      code,
      nome: result?.nome ?? code,
      // The bot's id in the room: it is with it that the offer dispute (glare) is
      // resolved on both sides.
      eu: state.socket.id,
      peers: result?.peers ?? [],
    });
    log.info("bot", `entrou na voz de ${code}: ${state.bot.usuario}`, {
      bot: state.bot.id,
      sala: code,
    });
    return { ok: true, code };
  }

  async function leaveVoice(state, reason = "pedido") {
    if (!state.voz) return;
    const code = state.voz;
    state.voz = null;
    await voice?.leave(state.socket);
    send(state, 0, "voice.left", { code, motivo: reason });
  }

  /**
   * The bot is streaming video (or stopped). The client's video panel only
   * appears through presence: the track alone is not enough. That is why the action exists.
   */
  function announcePresence(state, data) {
    if (!voice) return error(state, "A voz não está ligada neste servidor.", "voz");
    if (!state.voz)
      return error(state, "O bot não está numa sala de voz.", "voz");
    voice.presence?.(state.socket, { screenSharing: Boolean(data?.transmitindo) });
  }

  /**
   * Delivers the click to the bot as an event, with the same snapshot that
   * `message.created` uses: who clicked, the room, and the voice the person is in.
   */
  function sendInteraction(state, button, data) {
    const id = `int_${randomUUID()}`;
    const author = data.autor ?? {};
    send(state, 0, "interaction.created", {
      id,
      sala: data.sala ?? null,
      action: button.action,
      actionText: button.actionText ?? null,
      texto: button.texto ?? null,
      autor: author.nome ?? null,
      autorId: author.id ?? null,
      autorVoz: voice?.whereIs?.({ contaId: author.id ?? null, nome: author.nome ?? null }) ?? null,
    });
    log.info("bot", `clique em "${button.action}" de ${state.bot.usuario}`, {
      bot: state.bot.id,
      sala: data.sala ?? null,
    });
    return { ok: true, id };
  }

  /**
   * Offer, answer, or candidate: goes straight to the peer, inside the same room.
   * Outside a room, the signal is silently ignored — same as the path for
   * people. A late candidate from a room the bot left (or from where the
   * panel removed it) is nobody's error and does not deserve an `error` response.
   */
  function signal(state, data) {
    if (!voice || !state.voz) return;
    const to = String(data?.para ?? "");
    if (!to || !data?.signal)
      return error(state, "Sinalização sem destino ou sem sinal.", "voz");
    const was = voice.sendTo(state.socket, to, data.signal);
    if (!was) return error(state, "Esse par não está na sala.", "voz");
  }

  /** Bot actions (op 4). Each one checks the scope before touching anything. */
  async function action(state, rawData) {
    const data = normalizeAction(rawData);
    if (!state.bot) {
      close(state, CLOSE_CODES.tokenInvalido, "identifique-se antes");
      return;
    }
    const kind = String(data?.tipo ?? "");

    if (kind === "mensagem") {
      if (!state.intents.includes("MESSAGES"))
        return error(state, "O bot não tem a intent MESSAGES.", "intent");
      const code = cleanCode(data.code);
      if (!channelToSpeak(state.bot, code))
        return error(
          state,
          `O bot não pode escrever em ${code ?? "canal nenhum"}.`,
          "canal",
        );
      if (!chat) return error(state, "O chat está desligado.", "chat");
      if (!state.rajada())
        return error(state, "Calma: muitas mensagens seguidas.", "limite");
      await chat.sendTextTo(state.socket, code, data.texto ?? data.messageText);
      return;
    }

    if (kind === "botoes") {
      // Buttons live on the bot's card: changing the list takes effect immediately, and whoever is
      // in the room receives `peer-updated` with the new list.
      state.botoes = cleanButtons(data?.botoes);
      if (state.voz) voice?.reannounce?.(state.socket);
      return;
    }

    if (kind === "comandos") {
      // Registering a command after `start()` must not require reconnecting.
      state.commands = cleanCommands(data?.comandos);
      return;
    }

    if (kind === "voz.entrar") return joinVoice(state, data);
    if (kind === "voz.sair") return leaveVoice(state);
    if (kind === "voz.presenca") return announcePresence(state, data);
    if (kind === "voice.signal") return signal(state, data);

    error(state, `Ação desconhecida: ${kind || "(vazia)"}.`, "acao");
  }

  function onMessage(state, raw) {
    state.ultimoSinal = now();
    let envelope;
    try {
      envelope = JSON.parse(String(raw));
    } catch {
      close(state, CLOSE_CODES.tokenInvalido, "envelope sem JSON");
      return;
    }
    const op = Number(envelope?.op);
    const d = envelope?.d ?? {};
    if (op === 2) return identify(state, d);
    if (op === 6) return resume(state, d);
    if (op === 4) return action(state, d);
    if (op === 1) {
      state.ws.send(JSON.stringify({ op: 11, d: null }));
      return;
    }
    close(state, CLOSE_CODES.tokenInvalido, `op desconhecida: ${op}`);
  }

  function onClose(state) {
    if (!state.vivo) return;
    state.vivo = false;
    states.delete(state);
    if (state.socket) {
      bySocket.delete(state.socket.id);
      chat?.stopWatching(state.socket);
      // Leaving the voice room is what notifies `peer-left` to those who stayed.
      if (state.voz) voice?.leave(state.socket);
    }
    const owner = state.botId ? byBot.get(state.botId) : null;
    // The buffer stays: whoever reconnects with `resume` receives what they missed.
    if (owner && owner.connection === state) owner.connection = null;
    if (state.bot) {
      log.info("bot", `desconectado: ${state.bot.usuario}`, {
        bot: state.botId,
      });
      onPresence();
    }
  }

  function onConnection(ws) {
    const state = {
      ws,
      bot: null,
      botId: null,
      sessao: null,
      intents: [],
      channels: new Map(),
      socket: null,
      rajada: null,
      // Voice room the bot is in now (null = outside).
      voz: null,
      // Commands announced in identify (or updated later, in `commands`).
      commands: [],
      ultimoSinal: now(),
      vivo: true,
    };
    states.add(state);
    // `hello` goes out immediately, before anything else: it is what states the
    // heartbeat rate and the protocol version.
    send(state, 10, null, {
      heartbeatMs: HEARTBEAT_INTERVAL,
      versao: 1,
    });
    ws.on("message", (raw) => {
      try {
        onMessage(state, raw);
      } catch (failure) {
        log.error("bot", `gateway: ${failure.message}`);
      }
    });
    ws.on("pong", () => {
      state.ultimoSinal = now();
    });
    ws.on("close", () => onClose(state));
    ws.on("error", () => onClose(state));
  }

  wss.on("connection", (ws) => onConnection(ws));

  // A single watchdog for everyone: protocol ping (proxies count frames) and
  // disconnection of whoever stopped responding.
  const watcher = setInterval(() => {
    const instant = now();
    for (const state of states) {
      if (state.ws.readyState !== OPEN) continue;
      if (instant - state.ultimoSinal > NO_SIGNAL_FOR) {
        close(state, CLOSE_CODES.sessaoEncerrada, "batimento perdido");
        continue;
      }
      try {
        state.ws.ping();
      } catch {
        /* socket fechando */
      }
    }
  }, HEARTBEAT_INTERVAL);
  watcher.unref?.();

  return {
    /** Handles the `/bots/gateway` upgrade; returns false for everything else. */
    onUpgrade(request, socket, head) {
      let path;
      try {
        path = new URL(request.url, "http://local").pathname;
      } catch {
        return false;
      }
      if (path !== GATEWAY_PATH) return false;
      wss.handleUpgrade(request, socket, head, (ws) =>
        wss.emit("connection", ws),
      );
      return true;
    },

    /** Token rotated, revoked, or bot deactivated: the connection drops immediately. */
    disconnect(botId) {
      const owner = byBot.get(String(botId));
      if (owner?.connection)
        close(
          owner.connection,
          CLOSE_CODES.sessaoEncerrada,
          "sessão encerrada",
        );
    },

    connections: () => states.size,

    /** The bot's virtual socket (member id), for signaling and the like. */
    socketOf(memberId) {
      return bySocket.get(String(memberId))?.socket ?? null;
    },

    /** Moves a connected bot to another voice room, as if it had sent `voice.join`. */
    async moveVoice(memberId, code) {
      const state = bySocket.get(String(memberId));
      if (!state?.bot)
        return { ok: false, erro: "O bot não está conectado." };
      const destino = cleanCode(code);
      if (!destino)
        return { ok: false, erro: "Diga o canal de voz (`code`)." };
      if (state.voz === destino) return { ok: true, code: destino };
      const resultado = await joinVoice(state, { code: destino });
      return resultado?.ok ? resultado : { ok: false, erro: resultado?.erro };
    },

    /**
     * A text room was created: whoever has the wildcard starts listening to it. Without this,
     * "all channels" would only apply to rooms that existed at connection time.
     */
    onRoomCreated(_code, _kind) {
      // The wildcard covers the chat of text and voice rooms alike.
      for (const state of states) {
        if (!state.bot || !hasTextWildcard(state.bot)) continue;
        subscribeToChannels(state);
      }
    },

    /**
     * The panel changed the bot (channels, intents) and the change applies to open
     * connections: whoever lost a text channel stops listening, whoever lost the voice
     * room leaves it, and losing an intent drops the connection (the session
     * permission came in `identify`). Without this, "restricted by the token" would only apply
     * after restarting the bot.
     */
    onConfigChange(bot) {
      for (const state of states) {
        if (!state.bot || state.bot.id !== bot?.id) continue;
        const lostIntent = state.intents.some(
          (intent) => !(bot.intents ?? []).includes(intent),
        );
        if (lostIntent) {
          close(
            state,
            CLOSE_CODES.intentNaoPermitida,
            "o painel tirou uma intent desta conexão",
          );
          continue;
        }
        state.bot = { ...state.bot, ...bot };
        if (state.socket) {
          state.socket.name = state.bot.exibicao || state.bot.usuario;
          state.socket.conta = botProfile(state.bot);
        }
        state.channels = new Map(
          (bot.canaisTexto ?? []).map((channel) => [channel.code, channel]),
        );
        subscribeToChannels(state);
        if (state.voz && !canJoinVoice(state.bot, state.voz))
          void leaveVoice(state, "acesso");
        else if (state.voz) voice?.reannounce?.(state.socket);
      }
      onPresence();
    },

    /** Commands announced by a connected bot (empty if it is not connected). */
    commandsOf(botId) {
      return byBot.get(String(botId))?.connection?.commands ?? [];
    },

    /** Buttons the bot put on its card now (empty if it is not connected). */
    buttonsOf(botId) {
      return byBot.get(String(botId))?.connection?.botoes ?? [];
    },

    /**
     * Someone clicked a button on the bot: becomes the `interaction.created` event.
     *
     * Returns `{ ok: false, erro }` when the bot is not connected or when the
     * action is not in its list — the caller reports this to the client.
     */
    trigger(botId, payload = {}) {
      const owner = byBot.get(String(botId));
      const state = owner?.connection;
      if (!state?.bot) return { ok: false, erro: "O bot não está conectado." };
      const action = String(payload.action ?? "");
      const button = buttonActions(state.botoes).find((item) => item.action === action);
      if (!button)
        return { ok: false, erro: "O bot não tem esse botão." };
      return sendInteraction(state, button, payload);
    },

    /** Is the bot connected now? (used by the room's people list) */
    isConnected(botId) {
      const owner = byBot.get(String(botId));
      return Boolean(owner?.connection && owner.connection.bot);
    },

    close() {
      clearInterval(watcher);
      for (const state of states) state.ws.terminate();
      states.clear();
      byBot.clear();
      bySocket.clear();
      wss.close();
    },
  };
}
