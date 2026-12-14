// HTTP surface for the home screen: public reading plus the in-place editor
// used by administrators on the main screen. The admin panel keeps its own
// Basic-auth routes; this path authenticates with the account JWT.
import { parseByteRange } from "../byte-range.js";
import { can } from "../accounts/roles.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const json = (response, status, body) => {
  response.writeHead(status, {
    ...CORS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  return response.end(JSON.stringify(body));
};

async function readJson(request, limit = 128 * 1024) {
  const parts = [];
  let total = 0;
  for await (const part of request) {
    total += part.length;
    if (total > limit) {
      const error = new Error("Request body is too large.");
      error.code = "too-large";
      throw error;
    }
    parts.push(part);
  }
  if (!parts.length) return {};
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    const error = new Error("Invalid JSON.");
    error.code = "invalid";
    throw error;
  }
}

export function createHomeRoutes({
  home = null,
  accounts = null,
  allowLocal = null,
  onChange = null,
} = {}) {
  async function editor(request) {
    if (!accounts) {
      // Local/desktop mode has no account module: the owner is the machine
      // running the server (the same rule used by the local profile).
      if (allowLocal?.(request)) return { profile: { dono: true } };
      return {
        error: 403,
        code: "modo-local",
        message: "A edição direta só está disponível na máquina do servidor.",
      };
    }
    const authorization = String(request.headers.authorization ?? "");
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length).trim()
      : "";
    if (!token)
      return {
        error: 401,
        code: "nao-autenticado",
        message: "Entre para editar a tela inicial.",
      };
    const profile = accounts.profileByAccess
      ? await accounts.profileByAccess(token)
      : (await accounts.socketByAccess(token))?.conta;
    if (!profile)
      return {
        error: 401,
        code: "sessao-expirada",
        message: "Sessão expirada. Entre novamente.",
      };
    if (!(profile.dono || can(profile.permissoes, "gerenciar_tela_inicial")))
      return {
        error: 403,
        code: "sem-permissao",
        message: "Você não tem permissão para isso.",
      };
    return { profile };
  }

  return async function handle(request, response, url) {
    if (!home) return false;

    if (
      request.method === "OPTIONS" &&
      (url.pathname === "/api/home" ||
        url.pathname === "/api/home/asset" ||
        url.pathname.startsWith("/home/assets/"))
    ) {
      response.writeHead(204, CORS).end();
      return true;
    }

    if (url.pathname === "/api/home" && request.method === "GET") {
      try {
        return json(response, 200, await home.publicContent());
      } catch {
        return json(response, 500, {
          erro: "Não foi possível carregar a tela inicial.",
        });
      }
    }

    if (url.pathname === "/api/home" && request.method === "PUT") {
      const auth = await editor(request);
      if (auth.error)
        return json(response, auth.error, {
          erro: auth.message,
          codigo:
            auth.code ?? (auth.error === 401 ? "nao-autenticado" : "sem-permissao"),
        });
      try {
        const input = await readJson(request);
        const content = await home.save(input);
        try {
          onChange?.();
        } catch {
          // A notification failure must not fail the save.
        }
        return json(response, 200, content);
      } catch (error) {
        return json(response, error?.code === "conflict" ? 409 : 400, {
          erro: error.message,
          codigo: error.code ?? "invalid",
        });
      }
    }

    if (url.pathname === "/api/home/asset" && request.method === "POST") {
      const auth = await editor(request);
      if (auth.error)
        return json(response, auth.error, {
          erro: auth.message,
          codigo:
            auth.code ?? (auth.error === 401 ? "nao-autenticado" : "sem-permissao"),
        });
      try {
        const saved = await home.saveAsset({
          stream: request,
          mime: request.headers["content-type"],
          name: url.searchParams.get("name") ?? undefined,
          declaredSize: Number(request.headers["content-length"]) || undefined,
        });
        return json(response, 201, { asset: saved });
      } catch (error) {
        const status = error?.code === "too-large" ? 413 : 400;
        return json(response, status, {
          erro: error.message,
          codigo: error.code ?? "invalid",
        });
      }
    }

    const match = /^\/home\/assets\/([0-9a-f-]{36})$/.exec(url.pathname);
    if (!match || request.method !== "GET") return false;

    const full = await home.openAsset(match[1]);
    if (!full) return response.writeHead(404, CORS).end();

    const range = request.headers.range
      ? parseByteRange(request.headers.range, full.size)
      : null;
    let opened = full;
    if (range) {
      full.stream?.destroy?.();
      const partial = await home.openAsset(match[1], range);
      if (!partial) return response.writeHead(416, CORS).end();
      opened = partial;
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? opened.size - 1;
    response.writeHead(range ? 206 : 200, {
      ...CORS,
      "Content-Type": opened.mime || "application/octet-stream",
      "Content-Length": end - start + 1,
      "Accept-Ranges": "bytes",
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${opened.size}` } : {}),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    opened.stream.pipe(response);
    return true;
  };
}
