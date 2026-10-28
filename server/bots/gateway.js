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

function balde({ capacidade, recargaMs }, agora) {
  let fichas = capacidade;
  let em = agora();
  return function consumir() {
    const instante = agora();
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

  function enviar(estado, op, t, d) {
    if (estado.ws.readyState !== ABERTO) return;
    if (op !== 0) {
      estado.ws.send(JSON.stringify({ op, d }));
      return;
    }
    const dono = estado.botId ? porBot.get(estado.botId) : null;
    if (!dono) return;
    const envelope = { op, t, d, s: ++dono.seq };
    dono.eventos.push(envelope);
    if (dono.eventos.length > BUFFER_DE_EVENTOS) dono.eventos.shift();
    estado.ws.send(JSON.stringify(envelope));
  }

  const erro = (estado, mensagem, codigo = "acao") =>
    enviar(estado, 0, "error", { codigo, mensagem });

  function fechar(estado, codigo, motivo) {
    try {
      estado.ws.close(codigo, motivo);
    } catch {
      estado.ws.terminate();
    }
  }

  /**
 * Channels this bot subscribes to read. No wild card is the list of
 * panel; with `*`, all text channels that currently exist are included.
 */
  function canaisParaOuvir(estado) {
    const lista = estado.bot?.canaisTexto ?? [];
    const codigos = new Set(
      lista.filter((canal) => canal.code !== CURINGA && canal.escutar).map((canal) => canal.code),
    );
    const curinga = lista.find((canal) => canal.code === CURINGA);
    if (curinga?.escutar)
      for (const sala of salas())
        if (sala.tipo === "texto") codigos.add(sala.code);
    return [...codigos];
  }

  /**
 * (Re)subscribes the connection to the channels it can read.
 */
  function inscreverNosCanais(estado) {
    if (!chat) return [];
    return chat.observar(estado.socket, canaisParaOuvir(estado));
  }

  /**
 * The socket that chat and rooms see: name, synthetic profile and `send`.
 */
  function socketVirtual(estado) {
    return {
      id: `bot:${estado.bot.id}`,
      name: estado.bot.exibicao || estado.bot.usuario,
      conta: perfilDoBot(estado.bot),
      bot: true,
      // The server only delivers to those who are "open" (`send` checks this). The bot
      // is: his connection is the gateway's WebSocket, not this object.
      readyState: ABERTO,
      send: (mensagem) => aoChat(estado, mensagem),
    };
  }

  /** What chat sends to the bot becomes a gateway event (nothing more). */
  function aoChat(estado, bruto) {
    // The server delivers already serialized (`send` does the JSON); the virtual socket
    // receives the text and unwraps it here.
    let mensagem = bruto;
    if (typeof bruto === "string") {
      try {
        mensagem = JSON.parse(bruto);
      } catch {
        return;
      }
    }
    if (!estado.bot || mensagem?.type === undefined) return;
    const sala = mensagem.sala ? limparCodigo(mensagem.sala) : null;
    // Chat subscription is done in `identify`, but **access** is checked on
    // every event: removing the room from the bot in the panel (or closing @all) must take effect
    // immediately, not only on the next connection.
    if (sala && !podeAcessar(estado.socket, sala)) return;

    // ---- voice: the server relays what peers send; no MESSAGES here
    if (mensagem.type === "signal") {
      enviar(estado, 0, "voice.signal", {
        de: mensagem.from,
        signal: mensagem.signal,
      });
      return;
    }
    if (mensagem.type === "peer-joined") {
      const peer = mensagem.peer ?? {};
      enviar(estado, 0, "voice.peer.joined", {
        id: peer.id,
        nome: peer.name,
        bot: Boolean(peer.bot),
      });
      return;
    }
    if (mensagem.type === "peer-left") {
      enviar(estado, 0, "voice.peer.left", { id: mensagem.id });
      return;
    }

    if (mensagem.type === "chat:erro") {
      erro(estado, String(mensagem.message ?? "O chat recusou."), "chat");
      return;
    }
    if (!estado.intents.includes("MESSAGES")) return;
    if (mensagem.type === "chat:mensagem") {
      const canal = sala ? canalDoBot(estado.bot, sala) : null;
      // `escutar` is the hard filter: outside it the bot does not even know the room exists.
      if (!canal || !canal.escutar) return;
      const item = mensagem.mensagem ?? {};
      const texto = item.texto ?? "";
      // The bot does not mention itself: writing "@myself" in the reply is not being called.
      const chamado =
        !(item.autorBot && item.autorId === estado.bot.id) &&
        mencionaOBot(estado.bot, texto);
      const doPrefixo = passaPeloPrefixo(canal, texto);
      // A channel with a prefix only delivers what starts with it — but `@bot`
      // crosses that: that is how you call the bot in a command room.
      if (!doPrefixo && !chamado) return;
      const dados = {
        id: item.id,
        sala,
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
      if (doPrefixo) enviar(estado, 0, "message.created", dados);
      if (chamado) enviar(estado, 0, "mention", dados);
      return;
    }
    if (mensagem.type === "chat:excluida") {
      const canal = sala ? canalDoBot(estado.bot, sala) : null;
      if (!canal || !canal.escutar) return;
      enviar(estado, 0, "message.deleted", {
        id: mensagem.mensagem?.id,
        sala,
      });
      return;
    }
    if (mensagem.type === "chat:removidas") {
      const canal = sala ? canalDoBot(estado.bot, sala) : null;
      if (!canal || !canal.escutar) return;
      for (const id of mensagem.ids ?? [])
        enviar(estado, 0, "message.deleted", { id, sala });
    }
  }

  async function identificar(estado, dados) {
    if (estado.bot) {
      fechar(estado, FECHAMENTOS.jaIdentificado, "identify repetido");
      return;
    }
    let bot;
    try {
      bot = await servico.autenticar(String(dados?.sessao ?? ""));
    } catch (falha) {
      const codigo =
        falha.codigo === "sessao-encerrada"
          ? FECHAMENTOS.sessaoEncerrada
          : falha.codigo === "sessao-invalida"
            ? FECHAMENTOS.sessaoExpirada
            : FECHAMENTOS.tokenInvalido;
      registro.aviso("bot", `identify recusado: ${falha.message}`);
      fechar(estado, codigo, falha.message);
      return;
    }
    if (estado.ws.readyState !== ABERTO) return;

    const pedidas = Array.isArray(dados?.intents)
      ? dados.intents.filter((intent) => typeof intent === "string")
      : [];
    const proibida = pedidas.find((intent) => !bot.intents.includes(intent));
    if (proibida) {
      fechar(
        estado,
        FECHAMENTOS.intentNaoPermitida,
        `intent não permitida: ${proibida}`,
      );
      return;
    }

    // One connection per bot: the old one drops (the process restarted, for example).
    const anterior = porBot.get(bot.id)?.estado;
    if (anterior && anterior !== estado) {
      anterior.bot = null;
      fechar(anterior, FECHAMENTOS.novaConexao, "outra conexão assumiu");
    }

    estado.bot = bot;
    estado.botId = bot.id;
    estado.sessao = String(dados.sessao);
    estado.intents = pedidas.length ? pedidas : [...bot.intents];
    estado.canais = new Map(
      (bot.canaisTexto ?? []).map((canal) => [canal.code, canal]),
    );
    estado.comandos = limparComandos(dados?.comandos);
    estado.botoes = limparBotoes(dados?.botoes);
    estado.socket = socketVirtual(estado);
    estado.rajada = balde(MENSAGENS, agora);
    porSocket.set(estado.socket.id, estado);

    const dono = porBot.get(bot.id) ?? { seq: 0, eventos: [], estado: null };
    dono.estado = estado;
    porBot.set(bot.id, dono);

    // Listens to the channels it is allowed to; chat decides which exist and grant access.
    const ouvindo = inscreverNosCanais(estado);

    enviar(estado, 0, "ready", {
      bot: { id: bot.id, usuario: bot.usuario, exibicao: bot.exibicao },
      canais: {
        texto: [...estado.canais.values()].map((canal) => ({ ...canal })),
        voz: [...(bot.canaisVoz ?? [])],
      },
      intents: estado.intents,
      ouvindo,
      comandos: estado.comandos,
      botoes: estado.botoes,
      iceServers: await iceServers(),
      sessao: estado.sessao,
    });
    registro.info("bot", `conectado: ${bot.usuario}`, {
      bot: bot.id,
      canais: ouvindo,
    });
  }

  /** Resume: same session, same connection. Replays what came after `seq`. */
  async function retomar(estado, dados) {
    if (!estado.bot) return identificar(estado, dados);
    try {
      await servico.autenticar(String(dados?.sessao ?? estado.sessao));
    } catch (falha) {
      const codigo =
        falha.codigo === "sessao-encerrada"
          ? FECHAMENTOS.sessaoEncerrada
          : FECHAMENTOS.sessaoExpirada;
      fechar(estado, codigo, falha.message);
      return;
    }
    if (Array.isArray(dados?.comandos))
      estado.comandos = limparComandos(dados.comandos);
    if (Array.isArray(dados?.botoes)) estado.botoes = limparBotoes(dados.botoes);
    const desde = Number(dados?.seq) || 0;
    const dono = porBot.get(estado.botId);
    if (!dono || desde <= 0) {
      enviar(estado, 0, "ready", {
        bot: {
          id: estado.bot.id,
          usuario: estado.bot.usuario,
          exibicao: estado.bot.exibicao,
        },
        canais: {
          texto: [...estado.canais.values()].map((canal) => ({ ...canal })),
          voz: [...(estado.bot.canaisVoz ?? [])],
        },
        intents: estado.intents,
        ouvindo: [...estado.canais.values()]
          .filter((canal) => canal.escutar)
          .map((canal) => canal.code),
        iceServers: await iceServers(),
        sessao: estado.sessao,
      });
      return;
    }
    for (const evento of dono.eventos)
      if (evento.s > desde && estado.ws.readyState === ABERTO)
        estado.ws.send(JSON.stringify(evento));
  }

  /**
   * Join voice: the server puts the bot in the room as one more mesh peer and
   * returns who is already there. The audio itself never passes through here.
   */
  async function entrarNaVoz(estado, dados) {
    if (!voz) return erro(estado, "A voz não está ligada neste servidor.", "voz");
    const code = limparCodigo(dados?.code);
    if (!code) return erro(estado, "Diga o canal de voz (`code`).", "canal");
    if (!podeEntrarNaVoz(estado.bot, code))
      return erro(estado, `O bot não pode entrar em ${code}.`, "canal");
    if (estado.voz) await voz.sair(estado.socket);
    estado.voz = null;
    const resultado = await voz.entrar(estado.socket, code);
    if (resultado?.erro) return erro(estado, resultado.erro, "voz");
    estado.voz = code;
    enviar(estado, 0, "voice.joined", {
      code,
      nome: resultado?.nome ?? code,
      // The bot's id in the room: it is with it that the offer dispute (glare) is
      // resolved on both sides.
      eu: estado.socket.id,
      peers: resultado?.peers ?? [],
    });
    registro.info("bot", `entrou na voz de ${code}: ${estado.bot.usuario}`, {
      bot: estado.bot.id,
      sala: code,
    });
  }

  async function sairDaVoz(estado, motivo = "pedido") {
    if (!estado.voz) return;
    const code = estado.voz;
    estado.voz = null;
    await voz?.sair(estado.socket);
    enviar(estado, 0, "voice.left", { code, motivo });
  }

  /**
   * The bot is streaming video (or stopped). The client's video panel only
   * appears through presence: the track alone is not enough. That is why the action exists.
   */
  function anunciarPresenca(estado, dados) {
    if (!voz) return erro(estado, "A voz não está ligada neste servidor.", "voz");
    if (!estado.voz)
      return erro(estado, "O bot não está numa sala de voz.", "voz");
    voz.presenca?.(estado.socket, { screenSharing: Boolean(dados?.transmitindo) });
  }

  /**
   * Delivers the click to the bot as an event, with the same snapshot that
   * `message.created` uses: who clicked, the room, and the voice the person is in.
   */
  function enviarInteracao(estado, botao, dados) {
    const id = `int_${randomUUID()}`;
    const autor = dados.autor ?? {};
    enviar(estado, 0, "interaction.created", {
      id,
      sala: dados.sala ?? null,
      action: botao.action,
      actionText: botao.actionText ?? null,
      texto: botao.texto ?? null,
      autor: autor.nome ?? null,
      autorId: autor.id ?? null,
      autorVoz: voz?.ondeEsta?.({ contaId: autor.id ?? null, nome: autor.nome ?? null }) ?? null,
    });
    registro.info("bot", `clique em "${botao.action}" de ${estado.bot.usuario}`, {
      bot: estado.bot.id,
      sala: dados.sala ?? null,
    });
    return { ok: true, id };
  }

  /**
   * Offer, answer, or candidate: goes straight to the peer, inside the same room.
   * Outside a room, the signal is silently ignored — same as the path for
   * people. A late candidate from a room the bot left (or from where the
   * panel removed it) is nobody's error and does not deserve an `error` response.
   */
  function sinalizar(estado, dados) {
    if (!voz || !estado.voz) return;
    const para = String(dados?.para ?? "");
    if (!para || !dados?.signal)
      return erro(estado, "Sinalização sem destino ou sem sinal.", "voz");
    const foi = voz.enviarPara(estado.socket, para, dados.signal);
    if (!foi) return erro(estado, "Esse par não está na sala.", "voz");
  }

  /** Bot actions (op 4). Each one checks the scope before touching anything. */
  async function acao(estado, dados) {
    if (!estado.bot) {
      fechar(estado, FECHAMENTOS.tokenInvalido, "identifique-se antes");
      return;
    }
    const tipo = String(dados?.tipo ?? "");

    if (tipo === "mensagem") {
      if (!estado.intents.includes("MESSAGES"))
        return erro(estado, "O bot não tem a intent MESSAGES.", "intent");
      const code = limparCodigo(dados.code);
      if (!canalParaFalar(estado.bot, code))
        return erro(
          estado,
          `O bot não pode escrever em ${code ?? "canal nenhum"}.`,
          "canal",
        );
      if (!chat) return erro(estado, "O chat está desligado.", "chat");
      if (!estado.rajada())
        return erro(estado, "Calma: muitas mensagens seguidas.", "limite");
      await chat.enviarTextoEm(estado.socket, code, dados.texto);
      return;
    }

    if (tipo === "botoes") {
      // Buttons live on the bot's card: changing the list takes effect immediately, and whoever is
      // in the room receives `peer-updated` with the new list.
      estado.botoes = limparBotoes(dados?.botoes);
      if (estado.voz) voz?.reanunciar?.(estado.socket);
      return;
    }

    if (tipo === "comandos") {
      // Registering a command after `start()` must not require reconnecting.
      estado.comandos = limparComandos(dados?.comandos);
      return;
    }

    if (tipo === "voz.entrar") return entrarNaVoz(estado, dados);
    if (tipo === "voz.sair") return sairDaVoz(estado);
    if (tipo === "voz.presenca") return anunciarPresenca(estado, dados);
    if (tipo === "voice.signal") return sinalizar(estado, dados);

    erro(estado, `Ação desconhecida: ${tipo || "(vazia)"}.`, "acao");
  }

  function aoMensagem(estado, bruto) {
    estado.ultimoSinal = agora();
    let envelope;
    try {
      envelope = JSON.parse(String(bruto));
    } catch {
      fechar(estado, FECHAMENTOS.tokenInvalido, "envelope sem JSON");
      return;
    }
    const op = Number(envelope?.op);
    const d = envelope?.d ?? {};
    if (op === 2) return identificar(estado, d);
    if (op === 6) return retomar(estado, d);
    if (op === 4) return acao(estado, d);
    if (op === 1) {
      estado.ws.send(JSON.stringify({ op: 11, d: null }));
      return;
    }
    fechar(estado, FECHAMENTOS.tokenInvalido, `op desconhecida: ${op}`);
  }

  function aoFechar(estado) {
    if (!estado.vivo) return;
    estado.vivo = false;
    estados.delete(estado);
    if (estado.socket) {
      porSocket.delete(estado.socket.id);
      chat?.pararDeObservar(estado.socket);
      // Leaving the voice room is what notifies `peer-left` to those who stayed.
      if (estado.voz) voz?.sair(estado.socket);
    }
    const dono = estado.botId ? porBot.get(estado.botId) : null;
    // The buffer stays: whoever reconnects with `resume` receives what they missed.
    if (dono && dono.estado === estado) dono.estado = null;
    if (estado.bot)
      registro.info("bot", `desconectado: ${estado.bot.usuario}`, {
        bot: estado.botId,
      });
  }

  function aoConexao(ws) {
    const estado = {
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
    estados.add(estado);
    // `hello` goes out immediately, before anything else: it is what states the
    // heartbeat rate and the protocol version.
    enviar(estado, 10, null, {
      heartbeatMs: INTERVALO_DE_BATIMENTO,
      versao: 1,
    });
    ws.on("message", (bruto) => {
      try {
        aoMensagem(estado, bruto);
      } catch (falha) {
        registro.erro("bot", `gateway: ${falha.message}`);
      }
    });
    ws.on("pong", () => {
      estado.ultimoSinal = agora();
    });
    ws.on("close", () => aoFechar(estado));
    ws.on("error", () => aoFechar(estado));
  }

  wss.on("connection", (ws) => aoConexao(ws));

  // A single watchdog for everyone: protocol ping (proxies count frames) and
  // disconnection of whoever stopped responding.
  const vigia = setInterval(() => {
    const instante = agora();
    for (const estado of estados) {
      if (estado.ws.readyState !== ABERTO) continue;
      if (instante - estado.ultimoSinal > SEM_SINAL_POR) {
        fechar(estado, FECHAMENTOS.sessaoEncerrada, "batimento perdido");
        continue;
      }
      try {
        estado.ws.ping();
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
      const dono = porBot.get(String(botId));
      if (dono?.estado)
        fechar(
          dono.estado,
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
      for (const estado of estados) {
        if (!estado.bot || !temCuringaDeTexto(estado.bot)) continue;
        inscreverNosCanais(estado);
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
      for (const estado of estados) {
        if (!estado.bot || estado.bot.id !== bot?.id) continue;
        const perdeuIntent = estado.intents.some(
          (intent) => !(bot.intents ?? []).includes(intent),
        );
        if (perdeuIntent) {
          fechar(
            estado,
            FECHAMENTOS.intentNaoPermitida,
            "o painel tirou uma intent desta conexão",
          );
          continue;
        }
        estado.bot = { ...estado.bot, ...bot };
        estado.canais = new Map(
          (bot.canaisTexto ?? []).map((canal) => [canal.code, canal]),
        );
        inscreverNosCanais(estado);
        if (estado.voz && !podeEntrarNaVoz(estado.bot, estado.voz))
          void sairDaVoz(estado, "acesso");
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
      const dono = porBot.get(String(botId));
      const estado = dono?.estado;
      if (!estado?.bot) return { ok: false, erro: "O bot não está conectado." };
      const action = String(dados.action ?? "");
      const botao = acoesDeBotoes(estado.botoes).find((item) => item.action === action);
      if (!botao)
        return { ok: false, erro: "O bot não tem esse botão." };
      return enviarInteracao(estado, botao, dados);
    },

    /** Is the bot connected now? (used by the room's people list) */
    estaConectado(botId) {
      const dono = porBot.get(String(botId));
      return Boolean(dono?.estado && dono.estado.bot);
    },

    encerrar() {
      clearInterval(vigia);
      for (const estado of estados) estado.ws.terminate();
      estados.clear();
      porBot.clear();
      porSocket.clear();
      wss.close();
    },
  };
}
