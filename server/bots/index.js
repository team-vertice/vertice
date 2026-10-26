// Módulo dos bots. Ponto único de entrada: o servidor monta com `criarBots` e
// conversa só por estes ganchos — rotas `/api/bots/`, o gateway (fase 3), a
// lista de bots para "quem enxerga" e o painel administrativo.
//
// Do servidor este módulo conhece só portas: `resolverSala` (nome da sala para a
// descoberta), `usuarioDeConta` (para o login do bot não colidir com gente) e
// `iceServers` (o mesmo ICE dos clientes, para a voz do bot).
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
 * @param {object} opcoes
 * @param {string} opcoes.dados            pasta do SQLite
 * @param {string} [opcoes.databaseUrl]    Postgres, quando há
 * @param {string} [opcoes.arquivoDoBanco]
 * @param {string} opcoes.segredo          o mesmo VERTICE_JWT_SEGREDO das sessões
 * @param {object} [opcoes.contas]         módulo de contas (modo publicado)
 * @param {object|null} [opcoes.chat]      módulo do chat (o bot lê e escreve por ele)
 * @param {object|null} [opcoes.voz]        porta da voz: entrar, sair, enviarPara
 * @param {(socket: object, codigo: string) => boolean} [opcoes.podeAcessar]
 * @param {(code: string) => object|null} [opcoes.resolverSala]
 * @param {() => object[]} [opcoes.salas]  salas existentes (expande o curinga `*`)
 * @param {() => Promise<object[]>} [opcoes.iceServers]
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

  // O login do bot não pode repetir o de uma pessoa (nem o nome de exibição):
  // `@nome` no chat precisa apontar para um só.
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
  // Girar token, revogar ou desativar derruba a conexão aberta do bot.
  servico.aoEncerrarSessao((botId) => gateway.derrubar(botId));
  // Editar canais/intents no painel vale para quem já está conectado.
  servico.aoMudarConfiguracao((bot) => gateway.aoMudarConfiguracao(bot));

  return {
    /** Trata `/api/bots/*`; devolve false se o pedido não é daqui. */
    aoHttp: (pedido, resposta) => rotas(pedido, resposta),

    /** Trata o upgrade de `/bots/gateway`; devolve false se não é dele. */
    aoUpgrade: (pedido, socket, head) => gateway.aoUpgrade(pedido, socket, head),
    gateway,

    /** Configuração do bot (as funções de administração ficam em `servico`). */
    servico,
    repositorio,

    /** Perfil sintético para o resto do servidor (sala, pessoas, menções). */
    perfilDe: async (botId) => perfilDoBot(await repositorio.porId(botId)),
    botsAtivos: () => repositorio.ativos(),
    /**
     * Comandos dos bots que escrevem neste canal, para o autocompletar do
     * cliente. Só o que o programa anunciou no identify: o servidor não inventa
     * comando nem executa nada.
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
          // O prefixo é do canal: é ele que o compositor insere antes do nome.
          prefixo: canal.prefixo ?? null,
          comandos,
        });
      }
      return saida;
    },

    /** Botões que o bot põe no card dele (vazio se ele não está conectado). */
    botoesDe: (botId) => gateway.botoesDe(botId),

    /** Clique num botão do bot: entrega `interaction.created` a ele. */
    acionar: (botId, dados) => gateway.acionar(botId, dados),

    /** Sala de texto nova: quem tem o curinga passa a ouvi-la. */
    aoSalaCriada: (codigo, tipo) => gateway.aoSalaCriada(codigo, tipo),

    /** Socket virtual do bot dentro da sala (para o relay de sinalização). */
    socketDe: (memberId) => gateway.socketDe(memberId),
    porUsuario: (usuario) => repositorio.porUsuario(usuario),

    async encerrar() {
      gateway.encerrar();
      await db.destroy();
    },
  };
}
