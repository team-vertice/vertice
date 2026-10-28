// Bots module. Single point of entry: the server mounts with `criarBots` and
// conversation only through these hooks — routes `/api/bots/`, the gateway (phase 3), the
// list of bots for "sighted" and the administrative panel.
//
// From the server this module only knows ports: `resolverSala` (name of the room for the
// discovery), `usuarioDeConta` (so the bot login doesn't collide with people) and
// `iceServers` (the same ICE as customers, for the bot's voice).
import { join } from "node:path";

import { abrirBanco } from "../chat/banco.js";
import { criarJwt } from "../contas/jwt.js";
import { criarRotas } from "./api.js";
import { canalParaFalar, perfilDoBot } from "./contrato.js";
import { criarGateway } from "./gateway.js";
import { migracoes } from "./migracoes.js";
import { criarRepositorio } from "./repositorio.js";
import { criarServicoDeBots } from "./servico.js";

/**
 * @param {object} options
 * @param {string} opcoes.dados SQLite folder
 * @param {string} [options.databaseUrl] Postgres, when there is
 * @param {string} [options.arquivoDoBanco]
 * @param {string} opcoes.segredo the same VERTICE_JWT_SEGREDO as sessions
 * @param {object} [opcoes.contas] accounts module (published mode)
 * @param {object|null} [opcoes.chat] chat module (the bot reads and writes for it)
 * @param {object|null} [opcoes.voz] voice port: enter, exit, enviarPara
 * @param {(socket: object, code: string) => boolean} [options.podeAcessar]
 * @param {(code: string) => object|null} [options.resolverSala]
 * @param {() => object[]} [opcoes.salas] existing rooms (expands wildcard `*`)
 * @param {() => Promise<object[]>} [options.iceServers]
 * @param {Function} [opcoes.registro]
 * @param {() => number} [opcoes.agora]
 */
export async function criarBots({
  dados,
  databaseUrl,
  arquivoDoBanco = join(dados, "bots.sqlite"),
  segredo,
  contas = null,
  chat = null,
  voz = null,
  podeAcessar = () => true,
  resolverSala = () => null,
  salas = () => [],
  iceServers = async () => [],
  registro = { info() {}, aviso() {}, erro() {} },
  agora = Date.now,
} = {}) {
  const db = await abrirBanco({
    url: databaseUrl,
    arquivo: arquivoDoBanco,
    migracoes,
    prefixo: "bots",
  });
  const repositorio = criarRepositorio(db);
  const jwt = criarJwt({ segredo, agora });

  // The bot's login cannot repeat a person's login (nor their display name):
  // `@nome` in chat must point to just one.
  const usuarioDeConta = async (usuario) => {
    if (!contas) return false;
    const perfis = await contas.perfisDasContas();
    return perfis.some(
      (perfil) =>
        String(perfil.usuario).toLowerCase() === usuario ||
        String(perfil.exibicao ?? "").toLowerCase() === usuario,
    );
  };

  const servico = criarServicoDeBots({
    repositorio,
    jwt,
    usuarioDeConta,
    resolverSala,
    agora,
    eventos: {
      info: (origem, mensagem, dados) => registro.info?.(origem, mensagem, dados),
      aviso: (origem, mensagem, dados) => registro.aviso?.(origem, mensagem, dados),
    },
  });

  const rotas = criarRotas({ servico, chat, salas, iceServers, registro });
  const gateway = criarGateway({
    servico,
    chat,
    voz,
    podeAcessar,
    salas,
    iceServers,
    registro,
    agora,
  });
  // Rotating token, revoking or deactivating drops the bot's open connection.
  servico.aoEncerrarSessao((botId) => gateway.derrubar(botId));
  // Editing channels/intents on the panel applies to those who are already connected.
  servico.aoMudarConfiguracao((bot) => gateway.aoMudarConfiguracao(bot));

  return {
    /**
 * Treats `/api/bots/*`; returns false if the request is not from here.
 */
    aoHttp: (pedido, resposta) => rotas(pedido, resposta),

    /**
 * Handles the upgrade from `/bots/gateway`; returns false if it is not his.
 */
    aoUpgrade: (pedido, socket, head) => gateway.aoUpgrade(pedido, socket, head),
    gateway,

    /**
 * Bot configuration (administration functions are at `servico`).
 */
    servico,
    repositorio,

    /**
 * Synthetic profile for the rest of the server (room, people, mentions).
 */
    perfilDe: async (botId) => perfilDoBot(await repositorio.porId(botId)),
    botsAtivos: () => repositorio.ativos(),
    /**
 * Commands from bots that write to this channel, to autocomplete the
 * customer. Just what the program announced in identify: the server does not invent
 * command doesn't even execute anything.
 */
    async comandosDaSala(codigo) {
      const code = String(codigo ?? "").toUpperCase().slice(0, 8);
      if (!code) return [];
      const saida = [];
      for (const bot of await repositorio.ativos()) {
        const canal = canalParaFalar(bot, code);
        if (!canal) continue;
        const comandos = gateway.comandosDe(bot.id);
        if (!comandos.length) continue;
        saida.push({
          id: bot.id,
          usuario: bot.usuario,
          exibicao: bot.exibicao,
          // The prefix belongs to the channel: it is what the composer inserts before the name.
          prefixo: canal.prefixo ?? null,
          comandos,
        });
      }
      return saida;
    },

    /**
 * Buttons that the bot places on his card (empty if he is not connected).
 */
    botoesDe: (botId) => gateway.botoesDe(botId),

    /**
 * Click on a bot button: deliver `interaction.created` to it.
 */
    acionar: (botId, dados) => gateway.acionar(botId, dados),

    /** A new text room: whoever has the wildcard starts listening to it. */
    aoSalaCriada: (codigo, tipo) => gateway.aoSalaCriada(codigo, tipo),

    /** The bot's virtual socket inside the room (for the signaling relay). */
    socketDe: (memberId) => gateway.socketDe(memberId),
    porUsuario: (usuario) => repositorio.porUsuario(usuario),

    async encerrar() {
      gateway.encerrar();
      await db.destroy();
    },
  };
}
