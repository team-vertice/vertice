// Regras dos bots: criar, configurar, girar token e trocar token por sessão.
// Não conhece WebSocket nem HTTP — recebe repositório, JWT e um relógio, como o
// serviço de contas. O gateway (fase 3) fala com este módulo, não com o banco.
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
  constructor(mensagem, codigo = "validacao") {
    super(mensagem);
    this.name = "ErroDeBot";
    this.codigo = codigo;
  }
}

/** Balde de fichas por chave: o mesmo padrão do serviço de contas. */
function criarBalde({ capacidade = 1, recargaMs = 60_000, agora = Date.now }) {
  const baldes = new Map();
  return function consumir(chave) {
    const instante = agora();
    let balde = baldes.get(chave);
    if (!balde) {
      balde = { fichas: capacidade, em: instante };
      baldes.set(chave, balde);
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
 * @param {ReturnType<import("../contas/jwt.js").criarJwt>} deps.jwt
 * @param {(usuario: string) => Promise<boolean>} [deps.usuarioDeConta]
 *   quem já usa este nome como login ou nome de exibição (contas)
 * @param {(codigo: string) => ({ code: string, name: string, tipo?: string } | null)} [deps.resolverSala]
 * @param {() => number} [deps.agora]
 * @param {{info: Function, aviso: Function}} [deps.eventos]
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

  // Quem precisa saber que as sessões de um bot acabaram (o gateway, para
  // derrubar a conexão na hora). Sem ouvinte, nada acontece.
  const encerramentos = new Set();
  // Quem precisa saber que a configuração de um bot mudou (o gateway, para
  // aplicar nos sockets abertos). Sem ouvinte, a mudança vale na próxima
  // conexão, como antes.
  const avisosDeConfiguracao = new Set();
  const avisarConfiguracao = (bot) => {
    for (const avisar of avisosDeConfiguracao) {
      try {
        avisar(bot);
      } catch {
        /* quem avisa não derruba o serviço */
      }
    }
  };

  const encerrarSessoes = (botId) => {
    for (const avisar of encerramentos) {
      try {
        avisar(botId);
      } catch {
        /* quem avisa não derruba o serviço */
      }
    }
  };

  async function exigirUsuarioLivre(usuario, proprioId = null) {
    if (!usuario)
      throw new ErroDeBot(
        "O login do bot precisa ter de 3 a 20 letras, números, ponto, hífen ou sublinhado.",
      );
    const doBot = await repositorio.porUsuario(usuario);
    if (doBot && doBot.id !== proprioId)
      throw new ErroDeBot("Já existe um bot com esse login.", "conflito");
    if (await usuarioDeConta(usuario))
      throw new ErroDeBot(
        "Esse nome já é usado por uma pessoa (login ou exibição).",
        "conflito",
      );
    return usuario;
  }

  /** Configuração já limpa: é o que o painel e a API aceitam. */
  function configuracao(bruto, atual = null) {
    const nome = limparNome(bruto?.nome ?? atual?.nome);
    if (!nome) throw new ErroDeBot("Dê um nome ao bot.");
    const exibicao = limparExibicao(bruto?.exibicao ?? atual?.exibicao) || nome;
    return {
      nome,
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
    const usuario = await exigirUsuarioLivre(
      usuarioDe(bruto?.usuario || config.exibicao),
    );
    const instante = agora();
    const bot = {
      id: ids(),
      ...config,
      usuario,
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
    // O token em claro só existe aqui: quem perdeu, gira de novo.
    return { bot: botPublico(bot), token };
  }

  const listar = () =>
    repositorio.listar().then((lista) => lista.map(botPublico));

  async function porId(id) {
    const bot = await repositorio.porId(id);
    if (!bot) throw new ErroDeBot("Bot não encontrado.", "nao-encontrado");
    return bot;
  }

  async function atualizar(id, bruto) {
    const bot = await porId(id);
    const config = configuracao(bruto, bot);
    let usuario = bot.usuario;
    if (bruto?.usuario !== undefined)
      usuario = await exigirUsuarioLivre(usuarioDe(bruto.usuario), bot.id);
    await repositorio.atualizarBot(bot.id, {
      ...config,
      usuario,
      atualizadoEm: agora(),
    });
    const publico = botPublico(await porId(bot.id));
    // Canais e intents novos valem para quem já está conectado.
    avisarConfiguracao(publico);
    return publico;
  }

  async function desativar(id, desativado) {
    const bot = await porId(id);
    await repositorio.atualizarBot(bot.id, {
      desativadoEm: desativado ? agora() : null,
      // Desativar derruba as sessões: não adianta continuar conectado.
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

  /** Token novo, e os antigos caem na hora (`tv` sobe). */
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
   * Token em claro → bot, sem abrir sessão. É o que a descoberta
   * (`GET /api/bots/gateway`) precisa: saber quem é, sem gastar partida.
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
   * Token em claro → sessão curta. Limita partidas por bot, para um token que
   * vazou não virar porta de força bruta.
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
    const sessao = await jwt.assinarBot({ botId: bot.id, tv: bot.tv, ttlMs });
    eventos.info("bot", `sessão aberta: ${bot.usuario}`, { bot: bot.id, ip });
    return { sessao, expiraEm: instante + ttlMs, bot: botPublico(bot) };
  }

  /**
   * Webhook de entrada: o segredo vale como credencial, então é gerado aqui e
   * mostrado uma vez. Guardar o hash é o que impede que um vazamento do banco
   * vire acesso de escrita no chat.
   */
  async function criarWebhook(id) {
    const bot = await porId(id);
    const segredo = segredoDeWebhook();
    await repositorio.atualizarBot(bot.id, {
      webhookSegredoHash: hashDeToken(segredo),
      atualizadoEm: agora(),
    });
    eventos.info("bot", `webhook criado: ${bot.usuario}`, { bot: bot.id });
    return {
      bot: botPublico(await porId(bot.id)),
      segredo,
      // Caminho relativo: quem monta a URL é quem sabe o endereço público.
      caminho: `/api/bots/webhook/${segredo}`,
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

  /** Segredo → bot. Webhook de bot desativado não vale. */
  async function botDoWebhook(segredo) {
    const bot = await repositorio.porWebhook(hashDeToken(segredo));
    if (!bot || bot.desativadoEm)
      throw new ErroDeBot("Webhook inválido ou revogado.", "credencial");
    return bot;
  }

  /** Sessão (JWT) → bot. `tv` diferente é sessão encerrada. */
  async function autenticar(sessao) {
    let payload;
    try {
      payload = await jwt.verificarBot(sessao);
    } catch {
      // Quem chama distingue "troque o token" (4002 no gateway) de "token
      // recusado" (4001). Por isso o código próprio.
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

  /** Descoberta: tudo o que o SDK precisa para operar este bot. */
  function descobrir(bot, { origem, iceServers = [], salas = [] } = {}) {
    const nomeDoCanal = (code) =>
      resolverSala(code)?.name ??
      salas.find((sala) => sala.code === code)?.name ??
      code;

    // Com curinga, a descoberta lista os canais que existem **agora** e mantém
    // o `*` no fim: é ele que vale para as salas criadas depois. Sem isso, o
    // programa do bot não saberia onde pode falar nem qual prefixo usar.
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
        .filter((sala) => sala.tipo === "texto")
        .filter((sala) => !canaisTexto.some((canal) => canal.code === sala.code))
        .map((sala) => ({
          code: sala.code,
          nome: sala.name,
          escutar: textoDoCuringa.escutar,
          falar: textoDoCuringa.falar,
          prefixo: textoDoCuringa.prefixo ?? null,
        }));
      // Antes do `*`, para o curinga ficar no fim da lista.
      const posicao = canaisTexto.findIndex((canal) => canal.code === CURINGA);
      canaisTexto.splice(posicao < 0 ? canaisTexto.length : posicao, 0, ...existentes);
    }

    const canaisVoz = (bot.canaisVoz ?? []).map((code) => ({
      code,
      nome: nomeDoCanal(code),
    }));
    if (temCuringaDeVoz(bot)) {
      const existentes = [];
      for (const sala of salas) {
        if (sala.tipo === "texto") continue;
        if (canaisVoz.some((canal) => canal.code === sala.code)) continue;
        existentes.push({ code: sala.code, nome: sala.name });
      }
      // O curinga fica no fim, como no texto.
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
    listar,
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

    /** Avisa quando a configuração de um bot muda; devolve como cancelar. */
    aoMudarConfiguracao(avisar) {
      avisosDeConfiguracao.add(avisar);
      return () => avisosDeConfiguracao.delete(avisar);
    },

    /** Avisa quando as sessões de um bot acabam; devolve como cancelar. */
    aoEncerrarSessao(avisar) {
      encerramentos.add(avisar);
      return () => encerramentos.delete(avisar);
    },
  };
}
