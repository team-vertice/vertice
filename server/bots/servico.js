// Bot rules: create, configure, rotate token and exchange token per session.
// Does not know WebSocket nor HTTP — receives repository, JWT and a clock, like
// account service. The gateway (phase 3) talks to this module, not the database.
import {
  CONTRATO,
  GATEWAY_VERSAO,
  LIMITES,
  botPublico,
  canaisDeTexto,
  canaisDeVoz,
  hashDeToken,
  limparExibicao,
  limparIntents,
  limparNome,
  CURINGA,
  limparPrefixo,
  perfilDoBot,
  temCuringaDeTexto,
  temCuringaDeVoz,
  segredoDeWebhook,
  tokenNovo,
  usuarioDe,
} from "./contrato.js";

export class ErroDeBot extends Error {
  constructor(message, codigo = "validacao") {
    super(message);
    this.name = "ErroDeBot";
    this.codigo = codigo;
  }
}

/**
 * Token bucket per key: the same standard as the accounts service.
 */
function criarBalde({ capacidade = 1, recargaMs = 60_000, agora = Date.now }) {
  const baldes = new Map();
  return function consumir(key) {
    const instante = agora();
    let balde = baldes.get(key);
    if (!balde) {
      balde = { fichas: capacidade, em: instante };
      baldes.set(key, balde);
    }
    const recargas = Math.floor((instante - balde.em) / recargaMs);
    if (recargas > 0) {
      balde.fichas = Math.min(capacidade, balde.fichas + recargas);
      balde.em = instante;
    }
    if (balde.fichas <= 0) return false;
    balde.fichas -= 1;
    return true;
  };
}

/**
 * @param {object} deps
 * @param {ReturnType<import("./repositorio.js").criarRepositorio>} deps.repositorio
 * @param {ReturnType<import("../accounts/jwt.js").criarJwt>} deps.jwt
 * @param {(user: string) => Promise<boolean>} [deps.usuarioDeConta]
 *   who already uses this name as a login or display name (accounts)
 * @param {(code: string) => ({ code: string, name: string, type?: string } | null)} [deps.resolverSala]
 * @param {() => number} [deps.agora]
 * @param {{info: Function, warning: Function}} [deps.eventos]
 * @param {() => string} [deps.ids]
 */
export function criarServicoDeBots({
  repositorio,
  jwt,
  usuarioDeConta = async () => false,
  resolverSala = () => null,
  agora = Date.now,
  eventos = { info() {}, aviso() {} },
  ids = () => globalThis.crypto.randomUUID(),
  sessaoSegundos = LIMITES.sessaoSegundos,
}) {
  const permitirIdentify = criarBalde({
    capacidade: LIMITES.identifyPorMinuto,
    recargaMs: 60_000,
    agora,
  });

  // Who needs to know that a bot's sessions are over (the gateway, for
  // drop the connection right away). Without a listener, nothing happens.
  const encerramentos = new Set();
  // Who needs to know that a bot's configuration has changed (the gateway, to
  // apply to open sockets). Without a listener, the change is valid next time
  // connection, as before.
  const avisosDeConfiguracao = new Set();
  const avisarConfiguracao = (bot) => {
    for (const notify of avisosDeConfiguracao) {
      try {
        notify(bot);
      } catch {
        /*
 * whoever warns does not take down the service
 */
      }
    }
  };

  const encerrarSessoes = (botId) => {
    for (const notify of encerramentos) {
      try {
        notify(botId);
      } catch {
        /*
 * whoever warns does not take down the service
 */
      }
    }
  };

  async function exigirUsuarioLivre(user, proprioId = null) {
    if (!user)
      throw new ErroDeBot(
        "O login do bot precisa ter de 3 a 20 letras, números, ponto, hífen ou sublinhado.",
      );
    const doBot = await repositorio.porUsuario(user);
    if (doBot && doBot.id !== proprioId)
      throw new ErroDeBot("Já existe um bot com esse login.", "conflito");
    if (await usuarioDeConta(user))
      throw new ErroDeBot(
        "Esse nome já é usado por uma pessoa (login ou exibição).",
        "conflito",
      );
    return user;
  }

  /**
 * Already clean configuration: this is what the panel and API accept.
 */
  function configuracao(bruto, atual = null) {
    const name = limparNome(bruto?.nome ?? atual?.nome);
    if (!name) throw new ErroDeBot("Dê um nome ao bot.");
    const exibicao = limparExibicao(bruto?.exibicao ?? atual?.exibicao) || name;
    return {
      nome: name,
      exibicao,
      intents: limparIntents(bruto?.intents ?? atual?.intents),
      canaisTexto: canaisDeTexto(bruto?.canaisTexto ?? atual?.canaisTexto),
      canaisVoz: canaisDeVoz(bruto?.canaisVoz ?? atual?.canaisVoz),
      prefixo:
        bruto?.prefixo === undefined
          ? (atual?.prefixo ?? null)
          : limparPrefixo(bruto.prefixo),
      webhookUrl:
        bruto?.webhookUrl === undefined
          ? (atual?.webhookUrl ?? null)
          : String(bruto.webhookUrl ?? "").trim().slice(0, 500) || null,
    };
  }

  async function criar(bruto) {
    const config = configuracao(bruto);
    const user = await exigirUsuarioLivre(
      usuarioDe(bruto?.usuario || config.exibicao),
    );
    const instante = agora();
    const bot = {
      id: ids(),
      ...config,
      usuario: user,
      webhookSegredoHash: null,
      tv: 0,
      criadoEm: instante,
      atualizadoEm: null,
      ultimoUsoEm: null,
      desativadoEm: null,
    };
    await repositorio.inserirBot(bot);
    const token = tokenNovo();
    await repositorio.inserirToken({
      id: ids(),
      botId: bot.id,
      hash: hashDeToken(token),
      rotulo: "principal",
      criadoEm: instante,
    });
    eventos.info("bot", `bot criado: ${bot.usuario}`, { bot: bot.id });
    // The clear token only exists here: whoever lost, spins again.
    return { bot: botPublico(bot), token };
  }

  const list = () =>
    repositorio.listar().then((list) => list.map(botPublico));

  async function porId(id) {
    const bot = await repositorio.porId(id);
    if (!bot) throw new ErroDeBot("Bot não encontrado.", "nao-encontrado");
    return bot;
  }

  async function atualizar(id, bruto) {
    const bot = await porId(id);
    const config = configuracao(bruto, bot);
    let user = bot.usuario;
    if (bruto?.usuario !== undefined)
      user = await exigirUsuarioLivre(usuarioDe(bruto.usuario), bot.id);
    await repositorio.atualizarBot(bot.id, {
      ...config,
      usuario: user,
      atualizadoEm: agora(),
    });
    const publico = botPublico(await porId(bot.id));
    // New channels and intents are valid for those who are already connected.
    avisarConfiguracao(publico);
    return publico;
  }

  async function desativar(id, desativado) {
    const bot = await porId(id);
    await repositorio.atualizarBot(bot.id, {
      desativadoEm: desativado ? agora() : null,
      // Deactivating drops the sessions: there is no point in staying connected.
      ...(desativado ? { tv: bot.tv + 1 } : {}),
      atualizadoEm: agora(),
    });
    if (desativado) {
      await repositorio.revogarTokensDoBot(bot.id, agora());
      encerrarSessoes(bot.id);
    }
    eventos.info(
      "bot",
      `bot ${desativado ? "desativado" : "reativado"}: ${bot.usuario}`,
      { bot: bot.id },
    );
    return botPublico(await porId(bot.id));
  }

  /** New token, and the old ones drop immediately (`tv` goes up). */
  async function girarToken(id) {
    const bot = await porId(id);
    const instante = agora();
    await repositorio.revogarTokensDoBot(bot.id, instante);
    const token = tokenNovo();
    await repositorio.inserirToken({
      id: ids(),
      botId: bot.id,
      hash: hashDeToken(token),
      rotulo: "principal",
      criadoEm: instante,
    });
    await repositorio.atualizarBot(bot.id, {
      tv: bot.tv + 1,
      atualizadoEm: instante,
    });
    encerrarSessoes(bot.id);
    eventos.info("bot", `token girado: ${bot.usuario}`, { bot: bot.id });
    return { bot: botPublico(await porId(bot.id)), token };
  }

  async function revogarTokens(id) {
    const bot = await porId(id);
    await repositorio.revogarTokensDoBot(bot.id, agora());
    await repositorio.atualizarBot(bot.id, {
      tv: bot.tv + 1,
      atualizadoEm: agora(),
    });
    encerrarSessoes(bot.id);
    eventos.aviso("bot", `tokens revogados: ${bot.usuario}`, { bot: bot.id });
    return botPublico(await porId(bot.id));
  }

  async function remover(id) {
    const bot = await porId(id);
    await repositorio.removerTokensDoBot(bot.id);
    await repositorio.removerBot(bot.id);
    encerrarSessoes(bot.id);
    eventos.info("bot", `bot apagado: ${bot.usuario}`, { bot: bot.id });
    return { id: bot.id };
  }

  /**
   * Clear token → bot, without opening a session. This is what discovery
   * (`GET /api/bots/gateway`) needs: to know who it is, without using up an attempt.
   */
  async function botDoToken(token) {
    const registro = await repositorio.tokenPorHash(hashDeToken(token));
    if (!registro || registro.revogadoEm)
      throw new ErroDeBot("Token de bot inválido ou revogado.", "credencial");
    const bot = await repositorio.porId(registro.botId);
    if (!bot || bot.desativadoEm)
      throw new ErroDeBot("Este bot está desativado.", "credencial");
    await repositorio.tocarUso(bot.id, agora());
    return bot;
  }

  /**
   * Clear token → short session. Limits starts per bot, so a leaked token
   * does not become a brute-force entry point.
   */
  async function trocarToken(token, { ip } = {}) {
    const registro = await repositorio.tokenPorHash(hashDeToken(token));
    if (!registro || registro.revogadoEm)
      throw new ErroDeBot("Token de bot inválido ou revogado.", "credencial");
    const bot = await repositorio.porId(registro.botId);
    if (!bot || bot.desativadoEm)
      throw new ErroDeBot("Este bot está desativado.", "credencial");
    if (!permitirIdentify(registro.botId))
      throw new ErroDeBot(
        "Muitas partidas seguidas; espere um minuto.",
        "limite",
      );
    const instante = agora();
    await repositorio.tocarUsoDoToken(registro.id, instante);
    await repositorio.tocarUso(bot.id, instante);
    const ttlMs = sessaoSegundos * 1000;
    const session = await jwt.assinarBot({ botId: bot.id, tv: bot.tv, ttlMs });
    eventos.info("bot", `sessão aberta: ${bot.usuario}`, { bot: bot.id, ip });
    return { sessao: session, expiraEm: instante + ttlMs, bot: botPublico(bot) };
  }

  /**
   * Incoming webhook: the secret acts as a credential, so it is generated here and
   * shown once. Storing the hash is what prevents a database leak
   * from becoming write access to chat.
   */
  async function criarWebhook(id) {
    const bot = await porId(id);
    const secret = segredoDeWebhook();
    await repositorio.atualizarBot(bot.id, {
      webhookSegredoHash: hashDeToken(secret),
      atualizadoEm: agora(),
    });
    eventos.info("bot", `webhook criado: ${bot.usuario}`, { bot: bot.id });
    return {
      bot: botPublico(await porId(bot.id)),
      segredo: secret,
      // Relative path: whoever builds the URL knows the public address.
      caminho: `/api/bots/webhook/${secret}`,
    };
  }

  async function removerWebhook(id) {
    const bot = await porId(id);
    await repositorio.atualizarBot(bot.id, {
      webhookSegredoHash: null,
      atualizadoEm: agora(),
    });
    eventos.aviso("bot", `webhook removido: ${bot.usuario}`, { bot: bot.id });
    return botPublico(await porId(bot.id));
  }

  /** Secret → bot. A deactivated bot's webhook is not valid. */
  async function botDoWebhook(secret) {
    const bot = await repositorio.porWebhook(hashDeToken(secret));
    if (!bot || bot.desativadoEm)
      throw new ErroDeBot("Webhook inválido ou revogado.", "credencial");
    return bot;
  }

  /** Session (JWT) → bot. A different `tv` means the session is over. */
  async function autenticar(session) {
    let payload;
    try {
      payload = await jwt.verificarBot(session);
    } catch {
      // The caller distinguishes "rotate the token" (4002 on the gateway) from "token
      // refused" (4001). Hence the dedicated code.
      throw new ErroDeBot(
        "Sessão expirada. Troque o token de novo.",
        "sessao-invalida",
      );
    }
    const bot = await repositorio.porId(payload.sub);
    if (!bot || bot.desativadoEm)
      throw new ErroDeBot("Este bot está desativado.", "credencial");
    if (Number(bot.tv) !== Number(payload.tv ?? 0))
      throw new ErroDeBot(
        "Sessão encerrada (o token foi girado). Troque o token de novo.",
        "sessao-encerrada",
      );
    return bot;
  }

  /** Discovery: everything the SDK needs to operate this bot. */
  function descobrir(bot, { origem, iceServers = [], salas = [] } = {}) {
    const nomeDoCanal = (code) =>
      resolverSala(code)?.name ??
      salas.find((room) => room.code === code)?.name ??
      code;

    // With a wildcard, discovery lists the channels that exist **now** and keeps
    // the `*` at the end: it is what applies to rooms created later. Without this, the
    // bot program would not know where it can speak or which prefix to use.
    const textoDoCuringa = (bot.canaisTexto ?? []).find(
      (canal) => canal.code === CURINGA,
    );
    const canaisTexto = (bot.canaisTexto ?? []).map((canal) => ({
      code: canal.code,
      nome: nomeDoCanal(canal.code),
      escutar: canal.escutar,
      falar: canal.falar,
      prefixo: canal.prefixo ?? null,
    }));
    if (temCuringaDeTexto(bot) && textoDoCuringa) {
      const existentes = salas
        .filter((room) => room.tipo === "texto")
        .filter((room) => !canaisTexto.some((canal) => canal.code === room.code))
        .map((room) => ({
          code: room.code,
          nome: room.name,
          escutar: textoDoCuringa.escutar,
          falar: textoDoCuringa.falar,
          prefixo: textoDoCuringa.prefixo ?? null,
        }));
      // Before `*`, so the wildcard stays at the end of the list.
      const posicao = canaisTexto.findIndex((canal) => canal.code === CURINGA);
      canaisTexto.splice(posicao < 0 ? canaisTexto.length : posicao, 0, ...existentes);
    }

    const canaisVoz = (bot.canaisVoz ?? []).map((code) => ({
      code,
      nome: nomeDoCanal(code),
    }));
    if (temCuringaDeVoz(bot)) {
      const existentes = [];
      for (const room of salas) {
        if (room.tipo === "texto") continue;
        if (canaisVoz.some((canal) => canal.code === room.code)) continue;
        existentes.push({ code: room.code, nome: room.name });
      }
      // The wildcard stays at the end, as in text.
      const posicao = canaisVoz.findIndex((canal) => canal.code === CURINGA);
      canaisVoz.splice(posicao < 0 ? canaisVoz.length : posicao, 0, ...existentes);
    }

    return {
      contrato: CONTRATO,
      bot: { id: bot.id, usuario: bot.usuario, exibicao: bot.exibicao },
      gateway: {
        versao: GATEWAY_VERSAO,
        url: `${origem}/bots/gateway`,
        heartbeatMs: 30_000,
      },
      canais: { texto: canaisTexto, voz: canaisVoz },
      intents: [...(bot.intents ?? [])],
      iceServers,
      limites: {
        mensagensPorMinuto: LIMITES.mensagensPorMinuto,
        identifyPorMinuto: LIMITES.identifyPorMinuto,
        sessaoSegundos,
      },
    };
  }

  return {
    criar,
    listar: list,
    porId,
    atualizar,
    desativar,
    girarToken,
    revogarTokens,
    remover,
    criarWebhook,
    removerWebhook,
    botDoWebhook,
    botDoToken,
    trocarToken,
    autenticar,
    descobrir,
    perfilDoBot,

    /** Notifies when a bot's configuration changes; returns how to cancel. */
    aoMudarConfiguracao(notify) {
      avisosDeConfiguracao.add(notify);
      return () => avisosDeConfiguracao.delete(notify);
    },

    /** Notifies when a bot's sessions end; returns how to cancel. */
    aoEncerrarSessao(notify) {
      encerramentos.add(notify);
      return () => encerramentos.delete(notify);
    },
  };
}
