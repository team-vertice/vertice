// Bot gateway: one WebSocket per bot, identified by the short session.
// Envelope `{ op, t, d, s }` — the same design everywhere (hello, identify,
// dispatch, heartbeat, resume), so SDK does not need special cases.
//
// The bot does not have a parallel path in the chat: it is a virtual socket with
// synthetic profile, then the room, channel and mention rules are those
// same as anyone else.
import { randomUUID } from "node:crypto";

import { WebSocketServer } from "ws";

import {
  CURINGA,
  LIMITES,
  canalDoBot,
  canalParaFalar,
  limparBotoes,
  limparCodigo,
  limparComandos,
  mencionaOBot,
  passaPeloPrefixo,
  podeEntrarNaVoz,
  temCuringaDeTexto,
  perfilDoBot,
} from "./contrato.js";

export const CAMINHO_DO_GATEWAY = "/bots/gateway";

const ABERTO = 1;
const BUFFER_DE_EVENTOS = 200;
const INTERVALO_DE_BATIMENTO = 30_000;
const SEM_SINAL_POR = 90_000;
// Bot blast: the same ceiling that discovery announces.
const MENSAGENS = { capacidade: LIMITES.mensagensPorMinuto, recargaMs: 60_000 };

/**
 * All clickable bot actions: icon items and actions within
 * text items (which carry the card text along with it, so the event can say where
 * the click came).
 */
const acoesDeBotoes = (botoes) =>
  (botoes ?? []).flatMap((item) =>
    item.actions
      ? Object.values(item.actions).map((acao) => ({ ...acao, texto: item.texto }))
      : [item],
  );

/**
 * Closing codes that SDK understands (are in the contract).
 */
export const FECHAMENTOS = {
  novaConexao: 4000,
  tokenInvalido: 4001,
  sessaoExpirada: 4002,
  intentNaoPermitida: 4003,
  jaIdentificado: 4005,
  sessaoEncerrada: 4009,
};

function balde({ capacidade, recargaMs }, now) {
  let fichas = capacidade;
  let em = now();
  return function consumir() {
    const instante = now();
    fichas = Math.min(capacidade, fichas + (instante - em) / recargaMs);
    em = instante;
    if (fichas < 1) return false;
    fichas -= 1;
    return true;
  };
}

/**
 * @param {object} deps
 * @param {object} deps.servico `criarServicoDeBots` (authenticate, discover…)
 * @param {object|null} [deps.chat] chat module (observe/enviarTextoEm)
 * @param {object|null} [deps.voz] voice port: `entrar`, `sair`, `enviarPara`
 * @param {(socket: object, code: string) => boolean} [deps.podeAcessar]
 *   Does the room still have access? (checked at each event, not just at registration)
 * @param {() => object[]} [deps.salas] existing rooms (for wildcard `*`)
 * @param {() => Promise<object[]>} [deps.iceServers] ICE to `ready`
 * @param {object} [deps.registro]
 * @param {() => number} [deps.agora]
 */
export function criarGateway({
  servico,
  chat = null,
  voz = null,
  podeAcessar = () => true,
  salas = () => [],
  iceServers = async () => [],
  registro = { info() {}, aviso() {}, erro() {} },
  agora = Date.now,
}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });
  /**
 * botId → { seq, events, state }: sequence and replay per bot, not per socket.
 */
  const porBot = new Map();
  // member id (`bot:<id>`) → connection: this is where the signaling of
  // clients finds the bot, which does not live in the server's socket map.
  const porSocket = new Map();
  const estados = new Set();

  function enviar(state, op, t, d) {
    if (state.ws.readyState !== ABERTO) return;
    if (op !== 0) {
      state.ws.send(JSON.stringify({ op, d }));
      return;
    }
    const owner = state.botId ? porBot.get(state.botId) : null;
    if (!owner) return;
    const envelope = { op, t, d, s: ++owner.seq };
    owner.eventos.push(envelope);
    if (owner.eventos.length > BUFFER_DE_EVENTOS) owner.eventos.shift();
    state.ws.send(JSON.stringify(envelope));
  }

  const error = (state, message, codigo = "acao") =>
    enviar(state, 0, "error", { codigo, mensagem: message });

  function fechar(state, codigo, motivo) {
    try {
      state.ws.close(codigo, motivo);
    } catch {
      state.ws.terminate();
    }
  }

  /**
 * Channels this bot subscribes to read. No wild card is the list of
 * panel; with `*`, all text channels that currently exist are included.
 */
  function canaisParaOuvir(state) {
    const list = state.bot?.canaisTexto ?? [];
    const codigos = new Set(
      list.filter((canal) => canal.code !== CURINGA && canal.escutar).map((canal) => canal.code),
    );
    const curinga = list.find((canal) => canal.code === CURINGA);
    if (curinga?.escutar)
      for (const room of salas())
        if (room.tipo === "texto") codigos.add(room.code);
    return [...codigos];
  }

  /**
 * (Re)subscribes the connection to the channels it can read.
 */
  function inscreverNosCanais(state) {
    if (!chat) return [];
    return chat.observar(state.socket, canaisParaOuvir(state));
  }

  /**
 * The socket that chat and rooms see: name, synthetic profile and `send`.
 */
  function socketVirtual(state) {
    return {
      id: `bot:${state.bot.id}`,
      name: state.bot.exibicao || state.bot.usuario,
      conta: perfilDoBot(state.bot),
      bot: true,
      // The server only delivers to those who are "open" (`send` checks this). The bot
      // is: his connection is the gateway's WebSocket, not this object.
      readyState: ABERTO,
      send: (message) => aoChat(state, message),
    };
  }

  /** What chat sends to the bot becomes a gateway event (nothing more). */
  function aoChat(state, bruto) {
    // The server delivers already serialized (`send` does the JSON); the virtual socket
    // receives the text and unwraps it here.
    let message = bruto;
    if (typeof bruto === "string") {
      try {
        message = JSON.parse(bruto);
      } catch {
        return;
      }
    }
    if (!state.bot || message?.type === undefined) return;
    const room = message.sala ? limparCodigo(message.sala) : null;
    // Chat subscription is done in `identify`, but **access** is checked on
    // every event: removing the room from the bot in the panel (or closing @all) must take effect
    // immediately, not only on the next connection.
    if (room && !podeAcessar(state.socket, room)) return;

    // ---- voice: the server relays what peers send; no MESSAGES here
    if (message.type === "signal") {
      enviar(state, 0, "voice.signal", {
        de: message.from,
        signal: message.signal,
      });
      return;
    }
    if (message.type === "peer-joined") {
      const peer = message.peer ?? {};
      enviar(state, 0, "voice.peer.joined", {
        id: peer.id,
        nome: peer.name,
        bot: Boolean(peer.bot),
      });
      return;
    }
    if (message.type === "peer-left") {
      enviar(state, 0, "voice.peer.left", { id: message.id });
      return;
    }

    if (message.type === "chat:erro") {
      error(state, String(message.message ?? "O chat recusou."), "chat");
      return;
    }
    if (!state.intents.includes("MESSAGES")) return;
    if (message.type === "chat:mensagem") {
      const canal = room ? canalDoBot(state.bot, room) : null;
      // `escutar` is the hard filter: outside it the bot does not even know the room exists.
      if (!canal || !canal.escutar) return;
      const item = message.mensagem ?? {};
      const text = item.texto ?? "";
      // The bot does not mention itself: writing "@myself" in the reply is not being called.
      const chamado =
        !(item.autorBot && item.autorId === state.bot.id) &&
        mencionaOBot(state.bot, text);
      const doPrefixo = passaPeloPrefixo(canal, text);
      // A channel with a prefix only delivers what starts with it — but `@bot`
      // crosses that: that is how you call the bot in a command room.
      if (!doPrefixo && !chamado) return;
      const data = {
        id: item.id,
        sala: room,
        autor: item.autor,
        autorId: item.autorId ?? null,
        autorBot: Boolean(item.autorBot),
        // Where the author is in voice right now (null = outside). Without this, the bot
        // would have to ask before replying "I will join your room".
        autorVoz: voz?.ondeEsta?.({
          contaId: item.autorId ?? null,
          nome: item.autor ?? null,
        }) ?? null,
        tipo: item.tipo,
        texto: item.texto ?? null,
        criadaEm: item.criadaEm,
        fixadaEm: item.fixadaEm ?? null,
        arquivo: item.arquivo ?? null,
        previa: item.previa ?? null,
      };
      if (doPrefixo) enviar(state, 0, "message.created", data);
      if (chamado) enviar(state, 0, "mention", data);
      return;
    }
    if (message.type === "chat:excluida") {
      const canal = room ? canalDoBot(state.bot, room) : null;
      if (!canal || !canal.escutar) return;
      enviar(state, 0, "message.deleted", {
        id: message.mensagem?.id,
        sala: room,
      });
      return;
    }
    if (message.type === "chat:removidas") {
      const canal = room ? canalDoBot(state.bot, room) : null;
      if (!canal || !canal.escutar) return;
      for (const id of message.ids ?? [])
        enviar(state, 0, "message.deleted", { id, sala: room });
    }
  }

  async function identificar(state, data) {
    if (state.bot) {
      fechar(state, FECHAMENTOS.jaIdentificado, "identify repetido");
      return;
    }
    let bot;
    try {
      bot = await servico.autenticar(String(data?.sessao ?? ""));
    } catch (falha) {
      const codigo =
        falha.codigo === "sessao-encerrada"
          ? FECHAMENTOS.sessaoEncerrada
          : falha.codigo === "sessao-invalida"
            ? FECHAMENTOS.sessaoExpirada
            : FECHAMENTOS.tokenInvalido;
      registro.aviso("bot", `identify recusado: ${falha.message}`);
      fechar(state, codigo, falha.message);
      return;
    }
    if (state.ws.readyState !== ABERTO) return;

    const pedidas = Array.isArray(data?.intents)
      ? data.intents.filter((intent) => typeof intent === "string")
      : [];
    const proibida = pedidas.find((intent) => !bot.intents.includes(intent));
    if (proibida) {
      fechar(
        state,
        FECHAMENTOS.intentNaoPermitida,
        `intent não permitida: ${proibida}`,
      );
      return;
    }

    // One connection per bot: the old one drops (the process restarted, for example).
    const anterior = porBot.get(bot.id)?.estado;
    if (anterior && anterior !== state) {
      anterior.bot = null;
      fechar(anterior, FECHAMENTOS.novaConexao, "outra conexão assumiu");
    }

    state.bot = bot;
    state.botId = bot.id;
    state.sessao = String(data.sessao);
    state.intents = pedidas.length ? pedidas : [...bot.intents];
    state.canais = new Map(
      (bot.canaisTexto ?? []).map((canal) => [canal.code, canal]),
    );
    state.comandos = limparComandos(data?.comandos);
    state.botoes = limparBotoes(data?.botoes);
    state.socket = socketVirtual(state);
    state.rajada = balde(MENSAGENS, agora);
    porSocket.set(state.socket.id, state);

    const owner = porBot.get(bot.id) ?? { seq: 0, eventos: [], estado: null };
    owner.estado = state;
    porBot.set(bot.id, owner);

    // Listens to the channels it is allowed to; chat decides which exist and grant access.
    const ouvindo = inscreverNosCanais(state);

    enviar(state, 0, "ready", {
      bot: { id: bot.id, usuario: bot.usuario, exibicao: bot.exibicao },
      canais: {
        texto: [...state.canais.values()].map((canal) => ({ ...canal })),
        voz: [...(bot.canaisVoz ?? [])],
      },
      intents: state.intents,
      ouvindo,
      comandos: state.comandos,
      botoes: state.botoes,
      iceServers: await iceServers(),
      sessao: state.sessao,
    });
    registro.info("bot", `conectado: ${bot.usuario}`, {
      bot: bot.id,
      canais: ouvindo,
    });
  }

  /** Resume: same session, same connection. Replays what came after `seq`. */
  async function retomar(state, data) {
    if (!state.bot) return identificar(state, data);
    try {
      await servico.autenticar(String(data?.sessao ?? state.sessao));
    } catch (falha) {
      const codigo =
        falha.codigo === "sessao-encerrada"
          ? FECHAMENTOS.sessaoEncerrada
          : FECHAMENTOS.sessaoExpirada;
      fechar(state, codigo, falha.message);
      return;
    }
    if (Array.isArray(data?.comandos))
      state.comandos = limparComandos(data.comandos);
    if (Array.isArray(data?.botoes)) state.botoes = limparBotoes(data.botoes);
    const desde = Number(data?.seq) || 0;
    const owner = porBot.get(state.botId);
    if (!owner || desde <= 0) {
      enviar(state, 0, "ready", {
        bot: {
          id: state.bot.id,
          usuario: state.bot.usuario,
          exibicao: state.bot.exibicao,
        },
        canais: {
          texto: [...state.canais.values()].map((canal) => ({ ...canal })),
          voz: [...(state.bot.canaisVoz ?? [])],
        },
        intents: state.intents,
        ouvindo: [...state.canais.values()]
          .filter((canal) => canal.escutar)
          .map((canal) => canal.code),
        iceServers: await iceServers(),
        sessao: state.sessao,
      });
      return;
    }
    for (const event of owner.eventos)
      if (event.s > desde && state.ws.readyState === ABERTO)
        state.ws.send(JSON.stringify(event));
  }

  /**
   * Join voice: the server puts the bot in the room as one more mesh peer and
   * returns who is already there. The audio itself never passes through here.
   */
  async function entrarNaVoz(state, data) {
    if (!voz) return error(state, "A voz não está ligada neste servidor.", "voz");
    const code = limparCodigo(data?.code);
    if (!code) return error(state, "Diga o canal de voz (`code`).", "canal");
    if (!podeEntrarNaVoz(state.bot, code))
      return error(state, `O bot não pode entrar em ${code}.`, "canal");
    if (state.voz) await voz.sair(state.socket);
    state.voz = null;
    const resultado = await voz.entrar(state.socket, code);
    if (resultado?.erro) return error(state, resultado.erro, "voz");
    state.voz = code;
    enviar(state, 0, "voice.joined", {
      code,
      nome: resultado?.nome ?? code,
      // The bot's id in the room: it is with it that the offer dispute (glare) is
      // resolved on both sides.
      eu: state.socket.id,
      peers: resultado?.peers ?? [],
    });
    registro.info("bot", `entrou na voz de ${code}: ${state.bot.usuario}`, {
      bot: state.bot.id,
      sala: code,
    });
  }

  async function sairDaVoz(state, motivo = "pedido") {
    if (!state.voz) return;
    const code = state.voz;
    state.voz = null;
    await voz?.sair(state.socket);
    enviar(state, 0, "voice.left", { code, motivo });
  }

  /**
   * The bot is streaming video (or stopped). The client's video panel only
   * appears through presence: the track alone is not enough. That is why the action exists.
   */
  function anunciarPresenca(state, data) {
    if (!voz) return error(state, "A voz não está ligada neste servidor.", "voz");
    if (!state.voz)
      return error(state, "O bot não está numa sala de voz.", "voz");
    voz.presenca?.(state.socket, { screenSharing: Boolean(data?.transmitindo) });
  }

  /**
   * Delivers the click to the bot as an event, with the same snapshot that
   * `message.created` uses: who clicked, the room, and the voice the person is in.
   */
  function enviarInteracao(state, botao, data) {
    const id = `int_${randomUUID()}`;
    const autor = data.autor ?? {};
    enviar(state, 0, "interaction.created", {
      id,
      sala: data.sala ?? null,
      action: botao.action,
      actionText: botao.actionText ?? null,
      texto: botao.texto ?? null,
      autor: autor.nome ?? null,
      autorId: autor.id ?? null,
      autorVoz: voz?.ondeEsta?.({ contaId: autor.id ?? null, nome: autor.nome ?? null }) ?? null,
    });
    registro.info("bot", `clique em "${botao.action}" de ${state.bot.usuario}`, {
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
  function sinalizar(state, data) {
    if (!voz || !state.voz) return;
    const para = String(data?.para ?? "");
    if (!para || !data?.signal)
      return error(state, "Sinalização sem destino ou sem sinal.", "voz");
    const foi = voz.enviarPara(state.socket, para, data.signal);
    if (!foi) return error(state, "Esse par não está na sala.", "voz");
  }

  /** Bot actions (op 4). Each one checks the scope before touching anything. */
  async function acao(state, data) {
    if (!state.bot) {
      fechar(state, FECHAMENTOS.tokenInvalido, "identifique-se antes");
      return;
    }
    const tipo = String(data?.tipo ?? "");

    if (tipo === "mensagem") {
      if (!state.intents.includes("MESSAGES"))
        return error(state, "O bot não tem a intent MESSAGES.", "intent");
      const code = limparCodigo(data.code);
      if (!canalParaFalar(state.bot, code))
        return error(
          state,
          `O bot não pode escrever em ${code ?? "canal nenhum"}.`,
          "canal",
        );
      if (!chat) return error(state, "O chat está desligado.", "chat");
      if (!state.rajada())
        return error(state, "Calma: muitas mensagens seguidas.", "limite");
      await chat.enviarTextoEm(state.socket, code, data.texto);
      return;
    }

    if (tipo === "botoes") {
      // Buttons live on the bot's card: changing the list takes effect immediately, and whoever is
      // in the room receives `peer-updated` with the new list.
      state.botoes = limparBotoes(data?.botoes);
      if (state.voz) voz?.reanunciar?.(state.socket);
      return;
    }

    if (tipo === "comandos") {
      // Registering a command after `start()` must not require reconnecting.
      state.comandos = limparComandos(data?.comandos);
      return;
    }

    if (tipo === "voz.entrar") return entrarNaVoz(state, data);
    if (tipo === "voz.sair") return sairDaVoz(state);
    if (tipo === "voz.presenca") return anunciarPresenca(state, data);
    if (tipo === "voice.signal") return sinalizar(state, data);

    error(state, `Ação desconhecida: ${tipo || "(vazia)"}.`, "acao");
  }

  function aoMensagem(state, bruto) {
    state.ultimoSinal = agora();
    let envelope;
    try {
      envelope = JSON.parse(String(bruto));
    } catch {
      fechar(state, FECHAMENTOS.tokenInvalido, "envelope sem JSON");
      return;
    }
    const op = Number(envelope?.op);
    const d = envelope?.d ?? {};
    if (op === 2) return identificar(state, d);
    if (op === 6) return retomar(state, d);
    if (op === 4) return acao(state, d);
    if (op === 1) {
      state.ws.send(JSON.stringify({ op: 11, d: null }));
      return;
    }
    fechar(state, FECHAMENTOS.tokenInvalido, `op desconhecida: ${op}`);
  }

  function aoFechar(state) {
    if (!state.vivo) return;
    state.vivo = false;
    estados.delete(state);
    if (state.socket) {
      porSocket.delete(state.socket.id);
      chat?.pararDeObservar(state.socket);
      // Leaving the voice room is what notifies `peer-left` to those who stayed.
      if (state.voz) voz?.sair(state.socket);
    }
    const owner = state.botId ? porBot.get(state.botId) : null;
    // The buffer stays: whoever reconnects with `resume` receives what they missed.
    if (owner && owner.estado === state) owner.estado = null;
    if (state.bot)
      registro.info("bot", `desconectado: ${state.bot.usuario}`, {
        bot: state.botId,
      });
  }

  function aoConexao(ws) {
    const state = {
      ws,
      bot: null,
      botId: null,
      sessao: null,
      intents: [],
      canais: new Map(),
      socket: null,
      rajada: null,
      // Voice room the bot is in now (null = outside).
      voz: null,
      // Commands announced in identify (or updated later, in `comandos`).
      comandos: [],
      ultimoSinal: agora(),
      vivo: true,
    };
    estados.add(state);
    // `hello` goes out immediately, before anything else: it is what states the
    // heartbeat rate and the protocol version.
    enviar(state, 10, null, {
      heartbeatMs: INTERVALO_DE_BATIMENTO,
      versao: 1,
    });
    ws.on("message", (bruto) => {
      try {
        aoMensagem(state, bruto);
      } catch (falha) {
        registro.erro("bot", `gateway: ${falha.message}`);
      }
    });
    ws.on("pong", () => {
      state.ultimoSinal = agora();
    });
    ws.on("close", () => aoFechar(state));
    ws.on("error", () => aoFechar(state));
  }

  wss.on("connection", (ws) => aoConexao(ws));

  // A single watchdog for everyone: protocol ping (proxies count frames) and
  // disconnection of whoever stopped responding.
  const vigia = setInterval(() => {
    const instante = agora();
    for (const state of estados) {
      if (state.ws.readyState !== ABERTO) continue;
      if (instante - state.ultimoSinal > SEM_SINAL_POR) {
        fechar(state, FECHAMENTOS.sessaoEncerrada, "batimento perdido");
        continue;
      }
      try {
        state.ws.ping();
      } catch {
        /* socket fechando */
      }
    }
  }, INTERVALO_DE_BATIMENTO);
  vigia.unref?.();

  return {
    /** Handles the `/bots/gateway` upgrade; returns false for everything else. */
    aoUpgrade(pedido, socket, head) {
      let caminho;
      try {
        caminho = new URL(pedido.url, "http://local").pathname;
      } catch {
        return false;
      }
      if (caminho !== CAMINHO_DO_GATEWAY) return false;
      wss.handleUpgrade(pedido, socket, head, (ws) =>
        wss.emit("connection", ws),
      );
      return true;
    },

    /** Token rotated, revoked, or bot deactivated: the connection drops immediately. */
    derrubar(botId) {
      const owner = porBot.get(String(botId));
      if (owner?.estado)
        fechar(
          owner.estado,
          FECHAMENTOS.sessaoEncerrada,
          "sessão encerrada",
        );
    },

    conexoes: () => estados.size,

    /** The bot's virtual socket (member id), for signaling and the like. */
    socketDe(memberId) {
      return porSocket.get(String(memberId))?.socket ?? null;
    },

    /**
     * A text room was created: whoever has the wildcard starts listening to it. Without this,
     * "all channels" would only apply to rooms that existed at connection time.
     */
    aoSalaCriada(_codigo, tipo) {
      if (tipo !== "texto") return;
      for (const state of estados) {
        if (!state.bot || !temCuringaDeTexto(state.bot)) continue;
        inscreverNosCanais(state);
      }
    },

    /**
     * The panel changed the bot (channels, intents) and the change applies to open
     * connections: whoever lost a text channel stops listening, whoever lost the voice
     * room leaves it, and losing an intent drops the connection (the session
     * permission came in `identify`). Without this, "restricted by the token" would only apply
     * after restarting the bot.
     */
    aoMudarConfiguracao(bot) {
      for (const state of estados) {
        if (!state.bot || state.bot.id !== bot?.id) continue;
        const perdeuIntent = state.intents.some(
          (intent) => !(bot.intents ?? []).includes(intent),
        );
        if (perdeuIntent) {
          fechar(
            state,
            FECHAMENTOS.intentNaoPermitida,
            "o painel tirou uma intent desta conexão",
          );
          continue;
        }
        state.bot = { ...state.bot, ...bot };
        state.canais = new Map(
          (bot.canaisTexto ?? []).map((canal) => [canal.code, canal]),
        );
        inscreverNosCanais(state);
        if (state.voz && !podeEntrarNaVoz(state.bot, state.voz))
          void sairDaVoz(state, "acesso");
      }
    },

    /** Commands announced by a connected bot (empty if it is not connected). */
    comandosDe(botId) {
      return porBot.get(String(botId))?.estado?.comandos ?? [];
    },

    /** Buttons the bot put on its card now (empty if it is not connected). */
    botoesDe(botId) {
      return porBot.get(String(botId))?.estado?.botoes ?? [];
    },

    /**
     * Someone clicked a button on the bot: becomes the `interaction.created` event.
     *
     * Returns `{ ok: false, erro }` when the bot is not connected or when the
     * action is not in its list — the caller reports this to the client.
     */
    acionar(botId, dados = {}) {
      const owner = porBot.get(String(botId));
      const state = owner?.estado;
      if (!state?.bot) return { ok: false, erro: "O bot não está conectado." };
      const action = String(dados.action ?? "");
      const botao = acoesDeBotoes(state.botoes).find((item) => item.action === action);
      if (!botao)
        return { ok: false, erro: "O bot não tem esse botão." };
      return enviarInteracao(state, botao, dados);
    },

    /** Is the bot connected now? (used by the room's people list) */
    estaConectado(botId) {
      const owner = porBot.get(String(botId));
      return Boolean(owner?.estado && owner.estado.bot);
    },

    encerrar() {
      clearInterval(vigia);
      for (const state of estados) state.ws.terminate();
      estados.clear();
      porBot.clear();
      porSocket.clear();
      wss.close();
    },
  };
}
