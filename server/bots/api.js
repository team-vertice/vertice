// Rotas HTTP dos bots. Falam só com o serviço (que fala com o repositório) e
// devolvem JSON; nada aqui conhece WebSocket.
import { LIMITES, botPublico, canalParaFalar, canalParaOuvir, limparCodigo, perfilDoBot } from "./contrato.js";
import { ErroDeBot } from "./servico.js";

const STATUS = {
  validacao: 400,
  credencial: 401,
  permissao: 403,
  "nao-encontrado": 404,
  conflito: 409,
  grande: 413,
  limite: 429,
};

const json = (resposta, status, corpo) => {
  resposta.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  resposta.end(JSON.stringify(corpo));
  // Quem chama devolve true: é assim que o servidor sabe que a rota respondeu
  // (e não tenta servir o index do SPA em cima).
  return true;
};

/** Corpo JSON com teto: mensagem de bot é pequena; multipart é outra rota. */
async function lerJson(pedido, limite = 64 * 1024) {
  const partes = [];
  let total = 0;
  for await (const parte of pedido) {
    total += parte.length;
    if (total > limite) throw new ErroDeBot("Corpo grande demais.", "validacao");
    partes.push(parte);
  }
  if (!partes.length) return {};
  try {
    return JSON.parse(Buffer.concat(partes).toString("utf8"));
  } catch {
    throw new ErroDeBot("Corpo inválido: mande JSON.", "validacao");
  }
}

/** `Authorization: Bot <token>` ou `Bearer <sessão>`. */
function credencialDoPedido(pedido) {
  const [tipo, valor] = String(pedido.headers.authorization ?? "").split(" ");
  if (!valor) return null;
  if (tipo === "Bot") return { tipo: "token", valor: valor.trim() };
  if (tipo === "Bearer") return { tipo: "sessao", valor: valor.trim() };
  return null;
}

/** Origem do WebSocket a partir do próprio pedido (atrás de proxy ou não). */
function origemDoGateway(pedido) {
  const encaminhado = String(pedido.headers["x-forwarded-proto"] ?? "")
    .split(",")[0]
    .trim();
  const seguro = encaminhado ? encaminhado === "https" : Boolean(pedido.socket?.encrypted);
  const host = String(pedido.headers.host ?? "localhost");
  return `${seguro ? "wss" : "ws"}://${host}`;
}

/** Corpo cru com teto, usado pelo webhook quando não é JSON. */
async function lerTexto(pedido, limite = 32 * 1024) {
  const partes = [];
  let total = 0;
  for await (const parte of pedido) {
    total += parte.length;
    if (total > limite) throw new ErroDeBot("Corpo grande demais.", "grande");
    partes.push(parte);
  }
  return Buffer.concat(partes).toString("utf8");
}

export function criarRotas({ servico, chat = null, salas = () => [], iceServers = () => [], registro }) {
  // Rajada por bot, na API: o gateway tem o dele, e um bot pode usar os dois
  // caminhos ao mesmo tempo.
  const rajadas = new Map();
  function dentroDaRajada(botId, agora = Date.now) {
    const instante = agora();
    const atual = rajadas.get(botId) ?? { fichas: LIMITES.mensagensPorMinuto, em: instante };
    atual.fichas = Math.min(
      LIMITES.mensagensPorMinuto,
      atual.fichas + (instante - atual.em) / 60_000,
    );
    atual.em = instante;
    rajadas.set(botId, atual);
    if (atual.fichas < 1) return false;
    atual.fichas -= 1;
    return true;
  }

  /**
   * O socket que o chat enxerga. `send` não vai a lugar nenhum: numa chamada
   * HTTP a recusa do chat (que chega por `chat:erro`) vira o corpo da resposta.
   */
  function socketDoBot(bot, recusas) {
    return {
      id: `bot:${bot.id}`,
      name: bot.exibicao || bot.usuario,
      conta: perfilDoBot(bot),
      bot: true,
      send: (mensagem) => {
        // `send` do servidor já serializa; aqui o que interessa é o erro.
        let item = mensagem;
        if (typeof mensagem === "string") {
          try {
            item = JSON.parse(mensagem);
          } catch {
            return;
          }
        }
        if (item?.type === "chat:erro") recusas.push(String(item.message ?? ""));
      },
    };
  }

  async function botDoPedido(pedido) {
    const credencial = credencialDoPedido(pedido);
    if (!credencial)
      throw new ErroDeBot(
        "Mande `Authorization: Bot <token>` (ou Bearer <sessão>).",
        "credencial",
      );
    return credencial.tipo === "token"
      ? servico.botDoToken(credencial.valor)
      : servico.autenticar(credencial.valor);
  }

  return async function aoHttp(pedido, resposta) {
    const url = new URL(pedido.url, "http://local");
    if (!url.pathname.startsWith("/api/bots")) return false;
    try {
      // Descoberta: tudo o que o SDK precisa, a partir do token.
      if (pedido.method === "GET" && url.pathname === "/api/bots/gateway") {
        const bot = await botDoPedido(pedido);
        return json(
          resposta,
          200,
          servico.descobrir(bot, {
            origem: origemDoGateway(pedido),
            iceServers: await iceServers(),
            salas: salas(),
          }),
        );
      }

      // Troca do token por uma sessão curta (só com o token: sessão não gera
      // sessão, senão ela se renovaria para sempre).
      if (pedido.method === "POST" && url.pathname === "/api/bots/session") {
        const credencial = credencialDoPedido(pedido);
        if (credencial?.tipo !== "token")
          throw new ErroDeBot(
            "Mande o token do bot para abrir uma sessão.",
            "credencial",
          );
        const { sessao, expiraEm, bot } = await servico.trocarToken(
          credencial.valor,
          { ip: pedido.socket?.remoteAddress },
        );
        return json(resposta, 200, {
          sessao,
          expiraEm,
          bot,
          gateway: {
            versao: 1,
            url: `${origemDoGateway(pedido)}/bots/gateway`,
            heartbeatMs: 30_000,
          },
        });
      }

      // Identidade e canais resolvidos (diagnóstico).
      if (pedido.method === "GET" && url.pathname === "/api/bots/me") {
        const bot = await botDoPedido(pedido);
        return json(resposta, 200, {
          ...servico.descobrir(bot, {
            origem: origemDoGateway(pedido),
            iceServers: [],
            salas: salas(),
          }),
          limites: { ...LIMITES, sessaoSegundos: LIMITES.sessaoSegundos },
          configuracao: botPublico(bot),
        });
      }

      // ---- mensagens: as mesmas regras do chat, com o escopo de canal do bot
      const canalDeMensagens = /^\/api\/bots\/channels\/([A-Za-z0-9_-]{1,8})\/messages$/.exec(
        url.pathname,
      );
      if (canalDeMensagens && (pedido.method === "GET" || pedido.method === "POST")) {
        const bot = await botDoPedido(pedido);
        const code = limparCodigo(canalDeMensagens[1]);
        if (!code) throw new ErroDeBot("Canal inválido.", "validacao");
        if (!chat) throw new ErroDeBot("O chat está desligado.", "estado");
        const recusas = [];
        const socket = socketDoBot(bot, recusas);

        if (pedido.method === "GET") {
          if (!canalParaOuvir(bot, code))
            throw new ErroDeBot(
              `O bot não pode ler ${code}.`,
              "permissao",
            );
          const antesDe =
            Number(url.searchParams.get("antesDe")) || null;
          const historico = await chat.historicoDe(socket, code, { antesDe });
          if (historico.erro)
            throw new ErroDeBot(historico.erro, "permissao");
          return json(resposta, 200, historico);
        }

        if (!canalParaFalar(bot, code))
          throw new ErroDeBot(`O bot não pode escrever em ${code}.`, "permissao");
        if (!dentroDaRajada(bot.id))
          throw new ErroDeBot("Muitas mensagens seguidas.", "limite");

        // Dois corpos na mesma rota: JSON é texto; qualquer outro tipo é
        // arquivo/áudio indo cru para o armazenamento (como no upload do chat).
        const tipoDeConteudo = String(pedido.headers["content-type"] ?? "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        if (tipoDeConteudo && tipoDeConteudo !== "application/json") {
          const resultado = await chat.enviarArquivoEm(socket, code, {
            fluxo: pedido,
            nome: String(pedido.headers["x-vertice-nome"] ?? "arquivo"),
            mime: tipoDeConteudo,
            tipo:
              String(pedido.headers["x-vertice-tipo"] ?? "").toLowerCase() === "voz"
                ? "voz"
                : "arquivo",
          });
          if (resultado.erro)
            throw new ErroDeBot(
              resultado.erro,
              resultado.status === 413
                ? "grande"
                : resultado.status === 404
                  ? "nao-encontrado"
                  : "permissao",
            );
          return json(resposta, 201, {
            mensagem: { ...resultado.mensagem, sala: code },
          });
        }

        const corpo = await lerJson(pedido);
        const texto = corpo?.content ?? corpo?.texto ?? "";
        const mensagem = await chat.enviarTextoEm(socket, code, texto);
        if (!mensagem)
          throw new ErroDeBot(
            recusas[0] ?? "O chat recusou a mensagem.",
            "permissao",
          );
        return json(resposta, 201, { mensagem: { ...mensagem, sala: code } });
      }

      const umaMensagem = /^\/api\/bots\/messages\/([\w-]+)$/.exec(url.pathname);
      if (umaMensagem && pedido.method === "DELETE") {
        const bot = await botDoPedido(pedido);
        if (!chat) throw new ErroDeBot("O chat está desligado.", "estado");
        const code = limparCodigo(url.searchParams.get("canal"));
        if (!code) throw new ErroDeBot("Diga o canal (?canal=MURAL).", "validacao");
        const recusas = [];
        const apagada = await chat.apagarEm(
          socketDoBot(bot, recusas),
          code,
          umaMensagem[1],
        );
        if (!apagada)
          throw new ErroDeBot(recusas[0] ?? "Não encontrei a mensagem.", "permissao");
        resposta.writeHead(204);
        resposta.end();
        return true;
      }

      // ---- webhook de entrada: o segredo na URL é a credencial
      const webhook = /^\/api\/bots\/webhook\/([A-Za-z0-9_-]{20,})$/.exec(
        url.pathname,
      );
      if (webhook && pedido.method === "POST") {
        const bot = await servico.botDoWebhook(webhook[1]);
        if (!chat) throw new ErroDeBot("O chat está desligado.", "estado");
        const code = limparCodigo(url.searchParams.get("canal"));
        if (!code)
          throw new ErroDeBot("Diga o canal (?canal=MURAL).", "validacao");
        if (!canalParaFalar(bot, code))
          throw new ErroDeBot(`O bot não pode escrever em ${code}.`, "permissao");
        if (!dentroDaRajada(bot.id))
          throw new ErroDeBot("Muitas mensagens seguidas.", "limite");

        const tipo = String(pedido.headers["content-type"] ?? "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        // JSON (`{ content }`) ou texto puro, para um `curl --data` bastar.
        const texto =
          tipo === "application/json"
            ? (await lerJson(pedido))?.content ?? ""
            : await lerTexto(pedido);

        const recusas = [];
        const mensagem = await chat.enviarTextoEm(
          socketDoBot(bot, recusas),
          code,
          texto,
        );
        if (!mensagem)
          throw new ErroDeBot(recusas[0] ?? "O chat recusou a mensagem.", "permissao");
        return json(resposta, 201, { mensagem: { ...mensagem, sala: code } });
      }

      return json(resposta, 404, { erro: "Não encontrado." });
    } catch (erro) {
      const conhecido = erro instanceof ErroDeBot;
      if (!conhecido) registro?.erro?.("bot", `api: ${erro.message}`);
      return json(
        resposta,
        conhecido ? STATUS[erro.codigo] ?? 400 : 500,
        {
          erro: conhecido ? erro.message : "Não consegui concluir; tente de novo.",
          ...(conhecido ? { codigo: erro.codigo } : {}),
        },
      );
    }
  };
}
