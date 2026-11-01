// Routes from the admin panel to the bots. They stay here (and not in admin.js)
// because they mess with bot rules: the panel only authenticates and the service decides.
// The clear token appears **once**: at creation and at spin.
import { BotError } from "../bots/service.js";
import { DOCS_PAGE, asyncapi, openapi } from "../bots/specification/index.js";
import { FileTooLarge } from "../chat/storage.js";

const AVATAR_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};
const AVATAR_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

const STATUS = {
  validacao: 400,
  conflito: 409,
  "nao-encontrado": 404,
  credencial: 401,
  limite: 429,
};

const json = (response, status, body) => {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
};

async function readJson(request, limit = 32 * 1024) {
  const parts = [];
  let total = 0;
  for await (const part of request) {
    total += part.length;
    if (total > limit) throw new BotError("Corpo grande demais.");
    parts.push(part);
  }
  if (!parts.length) return {};
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new BotError("Corpo inválido: mande JSON.");
  }
}

/**
 * @param {object} deps
 * @param {object|null} deps.bots bots module (`server/bots/index.js`)
 * @param {() => object[]} [deps.salas] server rooms, for form
 * @param {object|null} [deps.avatarStorage] same storage used by account avatars
 * @param {number} [deps.avatarMaxMb] upload limit (0 = no limit)
 */
export function createBotRoutes({
  bots,
  rooms = () => [],
  avatarStorage = null,
  avatarMaxMb = 0,
}) {
  return async function handleBots(request, response, url) {
    const { pathname } = url;
    // Preview used by the panel itself. The main server also serves this URL for
    // clients; here it is enough for the first column image.
    if (request.method === "GET" && pathname.startsWith("/avatar/")) {
      const match = /^\/avatar\/([0-9a-f-]{36})\.(png|jpg|jpeg|gif|webp)$/i.exec(
        pathname,
      );
      if (!match || !avatarStorage) {
        response.writeHead(404).end();
        return true;
      }
      try {
        const file = await avatarStorage.open(match[1]);
        response.writeHead(200, {
          "Content-Type":
            AVATAR_MIME[match[2].toLowerCase()] ?? "application/octet-stream",
          "Content-Length": file.tamanho,
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
        });
        file.fluxo.pipe(response);
      } catch {
        response.writeHead(404).end();
      }
      return true;
    }
    if (!pathname.startsWith("/api/bots")) return false;
    // ---- bot contract: it is here, on the panel door, and not exposed on the
    // main server. It is GET reading; the panel password is enough.
    if (request.method === "GET" && pathname === "/api/bots/docs") {
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(DOCS_PAGE);
      return true;
    }
    if (request.method === "GET" && pathname === "/api/bots/openapi.json") {
      json(response, 200, openapi);
      return true;
    }
    if (request.method === "GET" && pathname === "/api/bots/asyncapi.json") {
      json(response, 200, asyncapi);
      return true;
    }

    if (!bots) {
      json(response, 503, {
        erro: "Bots desligados: o banco do módulo não abriu.",
      });
      return true;
    }
    try {
      // List + existing rooms: the form assembles the channels from here.
      if (request.method === "GET" && pathname === "/api/bots") {
        json(response, 200, {
          bots: await bots.service.list(),
          salas: rooms()
            .map((room) => ({
              code: room.code,
              name: room.name,
              tipo: room.tipo ?? "voz",
            }))
            .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
        });
        return true;
      }

      if (request.method === "POST" && pathname === "/api/bots") {
        const created = await bots.service.create(await readJson(request));
        json(response, 201, created);
        return true;
      }

      const avatarRoute = /^\/api\/bots\/([\w-]+)\/avatar$/.exec(pathname);
      if (avatarRoute && request.method === "POST") {
        if (!avatarStorage) {
          json(response, 503, {
            erro: "Avatares indisponíveis: storage não configurado.",
          });
          return true;
        }
        const mime = String(request.headers["content-type"] ?? "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        const ext = AVATAR_EXT[mime];
        if (!ext) {
          json(response, 415, {
            erro: "Envie PNG, JPG, GIF ou WebP.",
          });
          return true;
        }
        const limit =
          Number(avatarMaxMb) > 0
            ? Number(avatarMaxMb) * 1024 * 1024
            : Number.POSITIVE_INFINITY;
        const saved = await avatarStorage.save(
          request,
          limit,
          Number(request.headers["content-length"]),
        );
        try {
          const avatarUrl = `/avatar/${saved.id}.${ext}`;
          const before = await bots.service.byId(avatarRoute[1]);
          const bot = await bots.service.setAvatar(avatarRoute[1], {
            avatar: avatarUrl,
            mime,
          });
          const old = /^\/avatar\/([0-9a-f-]{36})\./.exec(
            before.avatar ?? "",
          );
          if (old) await avatarStorage.delete(old[1]).catch(() => undefined);
          json(response, 200, { bot });
        } catch (cause) {
          await avatarStorage.delete(saved.id).catch(() => undefined);
          throw cause;
        }
        return true;
      }
      if (avatarRoute && request.method === "DELETE") {
        const before = await bots.service.byId(avatarRoute[1]);
        const bot = await bots.service.setAvatar(avatarRoute[1], {
          avatar: null,
        });
        const old = /^\/avatar\/([0-9a-f-]{36})\./.exec(before.avatar ?? "");
        if (old) await avatarStorage.delete(old[1]).catch(() => undefined);
        json(response, 200, { bot });
        return true;
      }

      const one = /^\/api\/bots\/([\w-]+)$/.exec(pathname);
      const action =
        /^\/api\/bots\/([\w-]+)\/(token|desativar|ativar|webhook)$/.exec(pathname);

      if (one && request.method === "PATCH") {
        json(response, 200, {
          bot: await bots.service.update(one[1], await readJson(request)),
        });
        return true;
      }

      if (one && request.method === "DELETE") {
        await bots.service.remove(one[1]);
        response.writeHead(204);
        response.end();
        return true;
      }

      if (action) {
        const [, id, which] = action;
        if (which === "token" && request.method === "POST") {
          json(response, 200, await bots.service.rotateToken(id));
          return true;
        }
        if (which === "token" && request.method === "DELETE") {
          json(response, 200, { bot: await bots.service.revokeTokens(id) });
          return true;
        }
        if (which === "desativar" && request.method === "POST") {
          const body = await readJson(request);
          json(response, 200, {
            bot: await bots.service.disable(id, body?.desativado !== false),
          });
          return true;
        }
        if (which === "ativar" && request.method === "POST") {
          json(response, 200, { bot: await bots.service.disable(id, false) });
          return true;
        }
        if (which === "webhook" && request.method === "POST") {
          json(response, 200, await bots.service.createWebhook(id));
          return true;
        }
        if (which === "webhook" && request.method === "DELETE") {
          json(response, 200, { bot: await bots.service.removeWebhook(id) });
          return true;
        }
      }

      json(response, 404, { erro: "Não encontrado.", codigo: "nao-encontrado" });
      return true;
    } catch (cause) {
      if (cause instanceof FileTooLarge) {
        json(response, 413, { erro: "Imagem grande demais." });
        return true;
      }
      const known = cause instanceof BotError;
      json(response, known ? STATUS[cause.code] ?? 400 : 500, {
        erro: known ? cause.message : "Não consegui concluir; tente de novo.",
        ...(known ? { codigo: cause.code } : {}),
      });
      return true;
    }
  };
}
