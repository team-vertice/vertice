// Routes from the admin panel to the bots. They stay here (and not in admin.js)
// because they mess with bot rules: the panel only authenticates and the service decides.
// The clear token appears **once**: at creation and at spin.
import { ErroDeBot } from "../bots/service.js";
import { PAGINA_DE_DOCS, asyncapi, openapi } from "../bots/specification/index.js";

const STATUS = {
  validacao: 400,
  conflito: 409,
  "nao-encontrado": 404,
  credencial: 401,
  limite: 429,
};

const json = (resposta, status, body) => {
  resposta.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  resposta.end(JSON.stringify(body));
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
 * @param {object|null} deps.bots bots module (`server/bots/index.js`)
 * @param {() => object[]} [deps.salas] server rooms, for form
 */
export function criarRotasDeBots({ bots, salas = () => [] }) {
  return async function atenderBots(pedido, resposta, url) {
    const { pathname } = url;
    if (!pathname.startsWith("/api/bots")) return false;
    // ---- bot contract: it is here, on the panel door, and not exposed on the
    // main server. It is GET reading; the panel password is enough.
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
      // List + existing rooms: the form assembles the channels from here.
      if (pedido.method === "GET" && pathname === "/api/bots") {
        json(resposta, 200, {
          bots: await bots.servico.listar(),
          salas: salas()
            .map((room) => ({
              code: room.code,
              name: room.name,
              tipo: room.tipo ?? "voz",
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

      const one = /^\/api\/bots\/([\w-]+)$/.exec(pathname);
      const acao =
        /^\/api\/bots\/([\w-]+)\/(token|desativar|ativar|webhook)$/.exec(pathname);

      if (one && pedido.method === "PATCH") {
        json(resposta, 200, {
          bot: await bots.servico.atualizar(one[1], await lerJson(pedido)),
        });
        return true;
      }

      if (one && pedido.method === "DELETE") {
        await bots.servico.remover(one[1]);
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
          const body = await lerJson(pedido);
          json(resposta, 200, {
            bot: await bots.servico.desativar(id, body?.desativado !== false),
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

      json(resposta, 404, { erro: "Não encontrado.", codigo: "nao-encontrado" });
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
