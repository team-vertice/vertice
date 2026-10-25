// Rotas do painel administrativo para os bots. Ficam aqui (e não em admin.js)
// porque mexem com regra de bot: o painel só autentica e o serviço decide.
// O token em claro aparece **uma vez**: na criação e no giro.
import { ErroDeBot } from "../bots/servico.js";
import { PAGINA_DE_DOCS, asyncapi, openapi } from "../bots/especificacao/index.js";

const STATUS = {
  validacao: 400,
  conflito: 409,
  "nao-encontrado": 404,
  credencial: 401,
  limite: 429,
};

const json = (resposta, status, corpo) => {
  resposta.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  resposta.end(JSON.stringify(corpo));
};

async function lerJson(pedido, limite = 32 * 1024) {
  const partes = [];
  let total = 0;
  for await (const parte of pedido) {
    total += parte.length;
    if (total > limite) throw new ErroDeBot("Corpo grande demais.");
    partes.push(parte);
  }
  if (!partes.length) return {};
  try {
    return JSON.parse(Buffer.concat(partes).toString("utf8"));
  } catch {
    throw new ErroDeBot("Corpo inválido: mande JSON.");
  }
}

/**
 * @param {object} deps
 * @param {object|null} deps.bots  módulo de bots (`server/bots/index.js`)
 * @param {() => object[]} [deps.salas] salas do servidor, para o formulário
 */
export function criarRotasDeBots({ bots, salas = () => [] }) {
  return async function atenderBots(pedido, resposta, url) {
    const { pathname } = url;
    if (!pathname.startsWith("/api/bots")) return false;
    // ---- contrato dos bots: fica aqui, na porta do painel, e não exposto no
    // servidor principal. É GET de leitura; a senha do painel é o suficiente.
    if (pedido.method === "GET" && pathname === "/api/bots/docs") {
      resposta.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      resposta.end(PAGINA_DE_DOCS);
      return true;
    }
    if (pedido.method === "GET" && pathname === "/api/bots/openapi.json") {
      json(resposta, 200, openapi);
      return true;
    }
    if (pedido.method === "GET" && pathname === "/api/bots/asyncapi.json") {
      json(resposta, 200, asyncapi);
      return true;
    }

    if (!bots) {
      json(resposta, 503, {
        erro: "Bots desligados: o banco do módulo não abriu.",
      });
      return true;
    }
    try {
      // Lista + salas existentes: o formulário monta os canais daqui.
      if (pedido.method === "GET" && pathname === "/api/bots") {
        json(resposta, 200, {
          bots: await bots.servico.listar(),
          salas: salas()
            .map((sala) => ({
              code: sala.code,
              name: sala.name,
              tipo: sala.tipo ?? "voz",
            }))
            .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
        });
        return true;
      }

      if (pedido.method === "POST" && pathname === "/api/bots") {
        const criado = await bots.servico.criar(await lerJson(pedido));
        json(resposta, 201, criado);
        return true;
      }

      const um = /^\/api\/bots\/([\w-]+)$/.exec(pathname);
      const acao =
        /^\/api\/bots\/([\w-]+)\/(token|desativar|ativar|webhook)$/.exec(pathname);

      if (um && pedido.method === "PATCH") {
        json(resposta, 200, {
          bot: await bots.servico.atualizar(um[1], await lerJson(pedido)),
        });
        return true;
      }

      if (um && pedido.method === "DELETE") {
        await bots.servico.remover(um[1]);
        resposta.writeHead(204);
        resposta.end();
        return true;
      }

      if (acao) {
        const [, id, qual] = acao;
        if (qual === "token" && pedido.method === "POST") {
          json(resposta, 200, await bots.servico.girarToken(id));
          return true;
        }
        if (qual === "token" && pedido.method === "DELETE") {
          json(resposta, 200, { bot: await bots.servico.revogarTokens(id) });
          return true;
        }
        if (qual === "desativar" && pedido.method === "POST") {
          const corpo = await lerJson(pedido);
          json(resposta, 200, {
            bot: await bots.servico.desativar(id, corpo?.desativado !== false),
          });
          return true;
        }
        if (qual === "ativar" && pedido.method === "POST") {
          json(resposta, 200, { bot: await bots.servico.desativar(id, false) });
          return true;
        }
        if (qual === "webhook" && pedido.method === "POST") {
          json(resposta, 200, await bots.servico.criarWebhook(id));
          return true;
        }
        if (qual === "webhook" && pedido.method === "DELETE") {
          json(resposta, 200, { bot: await bots.servico.removerWebhook(id) });
          return true;
        }
      }

      json(resposta, 404, { erro: "Não encontrado." });
      return true;
    } catch (erro) {
      const conhecido = erro instanceof ErroDeBot;
      json(resposta, conhecido ? STATUS[erro.codigo] ?? 400 : 500, {
        erro: conhecido ? erro.message : "Não consegui concluir; tente de novo.",
        ...(conhecido ? { codigo: erro.codigo } : {}),
      });
      return true;
    }
  };
}
