// Gateway dos bots: um WebSocket por bot, identificado pela sessão curta.
// Envelope `{ op, t, d, s }` — o mesmo desenho em todo lugar (hello, identify,
// dispatch, heartbeat, resume), para o SDK não precisar de casos especiais.
//
// O bot não ganha um caminho paralelo no chat: ele é um socket virtual com
// perfil sintético, então as regras de sala, de canal e de menção são as
// mesmas de qualquer pessoa.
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
// Rajada do bot: o mesmo teto que a descoberta anuncia.
const MENSAGENS = { capacidade: LIMITES.mensagensPorMinuto, recargaMs: 60_000 };

/**
 * Todas as ações clicáveis do bot: os itens de ícone e as ações de dentro dos
 * itens de texto (que levam o texto do card junto, para o evento dizer de onde
 * veio o clique).
 */
const acoesDeBotoes = (botoes) =>
  (botoes ?? []).flatMap((item) =>
    item.actions
      ? Object.values(item.actions).map((acao) => ({ ...acao, texto: item.texto }))
      : [item],
  );

/** Códigos de fechamento que o SDK entende (estão no contrato). */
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
 * @param {object} deps.servico   `criarServicoDeBots` (autenticar, descobrir…)
 * @param {object|null} [deps.chat] módulo do chat (observar/enviarTextoEm)
 * @param {object|null} [deps.voz]  porta da voz: `entrar`, `sair`, `enviarPara`
 * @param {(socket: object, codigo: string) => boolean} [deps.podeAcessar]
 *   a sala ainda dá acesso? (checado a cada evento, não só na inscrição)
 * @param {() => object[]} [deps.salas] salas existentes (para o curinga `*`)
 * @param {() => Promise<object[]>} [deps.iceServers] ICE para o `ready`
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
  /** botId → { seq, eventos, estado }: sequência e replay por bot, não por socket. */
  const porBot = new Map();
  // id do membro (`bot:<id>`) → conexão: é por aqui que a sinalização dos
  // clientes encontra o bot, que não vive no mapa de sockets do servidor.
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
   * Canais em que este bot se inscreve para ler. Sem curinga é a lista do
   * painel; com `*`, entram todos os canais de texto que existem agora.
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

  /** (Re)inscreve a conexão nos canais que ela pode ler. */
  function inscreverNosCanais(estado) {
    if (!chat) return [];
    return chat.observar(estado.socket, canaisParaOuvir(estado));
  }

  /** O socket que o chat e as salas enxergam: nome, perfil sintético e `send`. */
  function socketVirtual(estado) {
    return {
      id: `bot:${estado.bot.id}`,
      name: estado.bot.exibicao || estado.bot.usuario,
      conta: perfilDoBot(estado.bot),
      bot: true,
      // O servidor só entrega a quem está "aberto" (`send` checa isto). O bot
      // está: a conexão dele é o WebSocket do gateway, não este objeto.
      readyState: ABERTO,
      send: (mensagem) => aoChat(estado, mensagem),
    };
  }

  /** O que o chat manda para o bot vira evento do gateway (nada mais). */
  function aoChat(estado, bruto) {
    // O servidor entrega já serializado (`send` faz o JSON); o socket virtual
    // recebe o texto e desfaz aqui.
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
    // A inscrição no chat é feita no `identify`, mas o **acesso** é conferido a
    // cada evento: tirar a sala do bot no painel (ou fechar @all) tem de valer
    // na hora, não só na próxima conexão.
    if (sala && !podeAcessar(estado.socket, sala)) return;

    // ---- voz: o servidor repassa o que os pares mandam; nada de MESSAGES aqui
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
      // `escutar` é o filtro duro: fora dele o bot nem sabe que a sala existe.
      if (!canal || !canal.escutar) return;
      const item = mensagem.mensagem ?? {};
      const texto = item.texto ?? "";
      // O bot não se marca: escrever "@eu mesmo" na resposta não é ser chamado.
      const chamado =
        !(item.autorBot && item.autorId === estado.bot.id) &&
        mencionaOBot(estado.bot, texto);
      const doPrefixo = passaPeloPrefixo(canal, texto);
      // Canal com prefixo só entrega o que começa por ele — mas o `@bot`
      // atravessa isso: é assim que se chama o bot numa sala de comandos.
      if (!doPrefixo && !chamado) return;
      const dados = {
        id: item.id,
        sala,
        autor: item.autor,
        autorId: item.autorId ?? null,
        autorBot: Boolean(item.autorBot),
        // Onde quem escreveu está na voz agora (null = fora). Sem isso, o bot
        // teria de perguntar antes de responder "entro na sua sala".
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

    // Uma conexão por bot: a antiga cai (o processo reiniciou, por exemplo).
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

    // Ouve os canais liberados; o chat decide quais existem e dão acesso.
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

  /** Retomada: mesma sessão, mesma conexão. Reenvia o que passou do `seq`. */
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
   * Entrar na voz: o servidor põe o bot na sala como mais um par da malha e
   * devolve quem já está lá. O áudio em si nunca passa por aqui.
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
      // O id do bot na sala: é com ele que a disputa de oferta (glare) é
      // resolvida dos dois lados.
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
   * O bot está transmitindo vídeo (ou parou). O painel de vídeo do cliente só
   * nasce pela presença: a track sozinha não basta. Por isso a ação existe.
   */
  function anunciarPresenca(estado, dados) {
    if (!voz) return erro(estado, "A voz não está ligada neste servidor.", "voz");
    if (!estado.voz)
      return erro(estado, "O bot não está numa sala de voz.", "voz");
    voz.presenca?.(estado.socket, { screenSharing: Boolean(dados?.transmitindo) });
  }

  /**
   * Entrega o clique ao bot como evento, com o mesmo retrato que
   * `message.created` usa: quem clicou, a sala e a voz em que a pessoa está.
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
   * Oferta, resposta ou candidato: vai direto ao par, dentro da mesma sala.
   * Fora de uma sala, o sinal é ignorado em silêncio — igual ao caminho das
   * pessoas. Candidato atrasado de uma sala da qual o bot saiu (ou de onde o
   * painel o tirou) não é erro de ninguém e não merece um `error` de resposta.
   */
  function sinalizar(estado, dados) {
    if (!voz || !estado.voz) return;
    const para = String(dados?.para ?? "");
    if (!para || !dados?.signal)
      return erro(estado, "Sinalização sem destino ou sem sinal.", "voz");
    const foi = voz.enviarPara(estado.socket, para, dados.signal);
    if (!foi) return erro(estado, "Esse par não está na sala.", "voz");
  }

  /** Ações do bot (op 4). Cada uma confere o escopo antes de tocar em algo. */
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
      // Os botões vivem no card do bot: trocar a lista vale na hora, e quem está
      // na sala recebe o `peer-updated` com a lista nova.
      estado.botoes = limparBotoes(dados?.botoes);
      if (estado.voz) voz?.reanunciar?.(estado.socket);
      return;
    }

    if (tipo === "comandos") {
      // Registrar um comando depois do `start()` não pode exigir reconectar.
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
      // Sair da sala de voz é o que avisa `peer-left` para quem ficou.
      if (estado.voz) voz?.sair(estado.socket);
    }
    const dono = estado.botId ? porBot.get(estado.botId) : null;
    // O buffer fica: quem reconectar com `resume` recebe o que perdeu.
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
      // Sala de voz em que o bot está agora (null = fora).
      voz: null,
      // Comandos anunciados no identify (ou atualizados depois, em `comandos`).
      comandos: [],
      ultimoSinal: agora(),
      vivo: true,
    };
    estados.add(estado);
    // O `hello` vai na hora, antes de qualquer coisa: é ele que diz o ritmo
    // do batimento e a versão do protocolo.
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

  // Um único vigia para todos: ping do protocolo (proxies contam quadros) e
  // queda de quem parou de responder.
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
    /** Trata o upgrade de `/bots/gateway`; devolve false para o resto. */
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

    /** Token girado, revogado ou bot desativado: a conexão cai na hora. */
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

    /** O socket virtual do bot (id do membro), para sinalização e afins. */
    socketDe(memberId) {
      return porSocket.get(String(memberId))?.socket ?? null;
    },

    /**
     * Nasceu uma sala de texto: quem tem o curinga passa a ouvi-la. Sem isso, o
     * "todos os canais" valeria só para as salas que existiam na conexão.
     */
    aoSalaCriada(_codigo, tipo) {
      if (tipo !== "texto") return;
      for (const estado of estados) {
        if (!estado.bot || !temCuringaDeTexto(estado.bot)) continue;
        inscreverNosCanais(estado);
      }
    },

    /**
     * O painel mudou o bot (canais, intents) e a mudança vale para as conexões
     * abertas: quem perdeu um canal de texto para de ouvir, quem perdeu a sala
     * de voz sai dela, e perder uma intent derruba a conexão (a permissão da
     * sessão veio no `identify`). Sem isso, “restrito pelo token” só valeria
     * depois de reiniciar o bot.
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

    /** Comandos anunciados por um bot conectado (vazio se ele não está). */
    comandosDe(botId) {
      return porBot.get(String(botId))?.estado?.comandos ?? [];
    },

    /** Botões que o bot pôs no card dele agora (vazio se ele não está). */
    botoesDe(botId) {
      return porBot.get(String(botId))?.estado?.botoes ?? [];
    },

    /**
     * Alguém clicou num botão do bot: vira o evento `interaction.created`.
     *
     * Devolve `{ ok: false, erro }` quando o bot não está conectado ou quando a
     * ação não está na lista dele — quem chamou responde isso ao cliente.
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

    /** O bot está conectado agora? (usado pela lista de pessoas da sala) */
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
