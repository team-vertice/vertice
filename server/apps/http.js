// HTTP surface for community apps: public catalog and static package files,
// plus authenticated upload and moderation routes. Local/desktop mode trusts
// the host machine, like the home editor, and auto-approves its uploads.
import { APP_PACKAGE_LIMITS } from "../../shared/apps.js";
import { can } from "../accounts/roles.js";
import { AppPackageError, parseAppPackage, safeAppPath } from "./package.js";
import { AppStoreError, buildAppCatalog } from "./store.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const APP_CSP =
  "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; " +
  "connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

function json(response, status, body) {
  response.writeHead(status, {
    ...CORS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  return response.end(JSON.stringify(body));
}

async function readJson(request, limit = 16 * 1024) {
  const parts = [];
  let total = 0;
  for await (const part of request) {
    total += part.length;
    if (total > limit) {
      const error = new Error("Corpo grande demais.");
      error.code = "too-large";
      throw error;
    }
    parts.push(part);
  }
  if (!parts.length) return {};
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    const error = new Error("JSON inválido.");
    error.code = "invalid";
    throw error;
  }
}

async function readBytes(request, limit) {
  const declared = Number(request.headers?.["content-length"]);
  if (Number.isFinite(declared) && declared > limit) {
    const error = new Error("O pacote do app é grande demais.");
    error.code = "too-large";
    throw error;
  }
  const parts = [];
  let total = 0;
  for await (const part of request) {
    total += part.length;
    if (total > limit) {
      const error = new Error("O pacote do app é grande demais.");
      error.code = "too-large";
      throw error;
    }
    parts.push(part);
  }
  return Buffer.concat(parts);
}

function decodePath(raw) {
  const segments = String(raw ?? "").split("/");
  const decoded = [];
  for (const segment of segments) {
    let value;
    try {
      value = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (!value || value.includes("/") || value.includes("\\")) return null;
    decoded.push(value);
  }
  return safeAppPath(decoded.join("/"));
}

export function createAppRoutes({
  store = null,
  accounts = null,
  allowLocal = null,
  onChange = null,
  log = null,
} = {}) {
  const managerOf = (profile) => {
    if (!profile) return false;
    if (profile.dono || profile.owner) return true;
    const permissions = profile.permissoes ?? profile.permissions ?? [];
    return permissions.includes("administrador") || can(permissions, "gerenciar_apps");
  };

  async function actorOf(request) {
    if (!accounts) {
      if (allowLocal?.(request))
        return {
          actor: { id: "local", name: "Local", dono: true },
          manager: true,
        };
      return {
        error: 403,
        code: "modo-local",
        message: "A publicação só está disponível na máquina do servidor.",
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
        message: "Entre para enviar ou moderar aplicativos.",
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
    return {
      actor: {
        id: profile.id ?? null,
        name:
          profile.exibicao ??
          profile.displayName ??
          profile.usuario ??
          profile.userName ??
          "Conta",
        dono: Boolean(profile.dono || profile.owner),
      },
      manager: managerOf(profile),
      profile,
    };
  }

  const changed = (action, id) => {
    try {
      onChange?.({ action, id });
    } catch {
      /* a broadcast failure must not fail the write */
    }
  };

  const errorResponse = (response, error) => {
    if (error instanceof AppPackageError || error instanceof AppStoreError) {
      const status =
        error.code === "too-large"
          ? 413
          : error.code === "not-found"
            ? 404
            : error.code === "pending" || error.code === "limit"
              ? 409
              : 400;
      return json(response, status, { erro: error.message, codigo: error.code });
    }
    if (error?.code === "too-large")
      return json(response, 413, { erro: error.message, codigo: "too-large" });
    if (error?.code === "invalid")
      return json(response, 400, { erro: error.message, codigo: "invalid" });
    log?.error?.("apps", `HTTP app request failed: ${error?.stack || error}`);
    return json(response, 500, {
      erro: "Não consegui concluir a operação com o aplicativo.",
      codigo: "erro",
    });
  };

  async function servePackageFile(request, response, url) {
    if (!store) return response.writeHead(404, CORS).end();
    const match = /^\/community-apps\/([a-z0-9-]{2,32})\/([0-9a-f-]{36})\/(.+)$/i.exec(
      url.pathname,
    );
    if (!match) return response.writeHead(404, CORS).end();
    const path = decodePath(match[3]);
    if (!path) return response.writeHead(404, CORS).end();
    const file = await store.openFile(match[1], match[2], path);
    if (!file) return response.writeHead(404, CORS).end();
    const textual =
      file.mime.startsWith("text/") ||
      file.mime.endsWith("javascript") ||
      file.mime === "application/json" ||
      file.mime === "image/svg+xml";
    response.writeHead(200, {
      ...CORS,
      "Content-Type": textual ? `${file.mime}; charset=utf-8` : file.mime,
      "Content-Length": file.size,
      "Content-Security-Policy": APP_CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), clipboard-write=()",
      "Cache-Control": "public, max-age=31536000, immutable",
    });
    response.end(request.method === "HEAD" ? undefined : file.bytes);
    return true;
  }

  return async function handle(request, response, url) {
    const path = url.pathname;
    if (!store) return false;

    if (
      request.method === "OPTIONS" &&
      (path === "/api/apps" ||
        path.startsWith("/api/apps/") ||
        path.startsWith("/community-apps/"))
    ) {
      response.writeHead(204, CORS).end();
      return true;
    }

    if (path === "/api/apps" && request.method === "GET") {
      return json(response, 200, buildAppCatalog(store)) && true;
    }

    if (path.startsWith("/community-apps/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(404, CORS).end();
        return true;
      }
      return servePackageFile(request, response, url);
    }

    if (path === "/api/apps/submissions" && request.method === "GET") {
      const auth = await actorOf(request);
      if (auth.error)
        return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
      const data = store.submissionsFor(auth.actor, auth.manager);
      return json(response, 200, {
        canSubmit: true,
        canManage: auth.manager,
        ...data,
      }) && true;
    }

    if (path === "/api/apps" && request.method === "POST") {
      const auth = await actorOf(request);
      if (auth.error)
        return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
      try {
        const bytes = await readBytes(
          request,
          APP_PACKAGE_LIMITS.maxPackageBytes,
        );
        const parsed = await parseAppPackage(bytes);
        const result = await store.submit(parsed, auth.actor, {
          autoApprove: auth.manager,
        });
        changed(result.status === "approved" ? "published" : "submitted", parsed.manifest.id);
        return json(
          response,
          result.status === "approved" ? 201 : 202,
          result,
        ) && true;
      } catch (error) {
        return errorResponse(response, error) && true;
      }
    }

    const actionMatch = /^\/api\/apps\/([a-z0-9-]{2,32})(?:\/(approve|reject))?$/.exec(
      path,
    );
    if (actionMatch) {
      const id = actionMatch[1];
      const action = actionMatch[2] ?? "";
      if (request.method === "POST" && (action === "approve" || action === "reject")) {
        const auth = await actorOf(request);
        if (auth.error)
          return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
        if (!auth.manager)
          return json(response, 403, {
            erro: "Você não tem permissão para moderar aplicativos.",
            codigo: "sem-permissao",
          }) && true;
        try {
          const result =
            action === "approve"
              ? await store.approve(id, auth.actor)
              : await store.reject(id);
          changed(action === "approve" ? "approved" : "rejected", id);
          return json(response, 200, result) && true;
        } catch (error) {
          return errorResponse(response, error) && true;
        }
      }
      if (request.method === "PATCH" && !action) {
        const auth = await actorOf(request);
        if (auth.error)
          return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
        if (!auth.manager)
          return json(response, 403, {
            erro: "Você não tem permissão para moderar aplicativos.",
            codigo: "sem-permissao",
          }) && true;
        try {
          const body = await readJson(request);
          if (typeof body.disabled !== "boolean") {
            const error = new Error("Informe disabled: true ou false.");
            error.code = "invalid";
            throw error;
          }
          const result = await store.setDisabled(id, body.disabled);
          changed(body.disabled ? "disabled" : "enabled", id);
          return json(response, 200, result) && true;
        } catch (error) {
          return errorResponse(response, error) && true;
        }
      }
      if (request.method === "DELETE" && !action) {
        const auth = await actorOf(request);
        if (auth.error)
          return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
        if (!auth.manager)
          return json(response, 403, {
            erro: "Você não tem permissão para moderar aplicativos.",
            codigo: "sem-permissao",
          }) && true;
        try {
          const result = await store.remove(id);
          changed("removed", id);
          return json(response, 200, result) && true;
        } catch (error) {
          return errorResponse(response, error) && true;
        }
      }
    }

    if (path === "/api/apps" || path.startsWith("/api/apps/")) {
      return json(response, 404, {
        erro: "Não encontrado.",
        codigo: "nao-encontrado",
      }) && true;
    }
    return false;
  };
}
