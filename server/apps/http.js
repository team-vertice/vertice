// HTTP surface for visual apps on the main server.
//
// Deploy mode exposes only the public catalog, the official catalog proxy and
// the approved package files: upload/moderation moved to the developer panel.
// Local/desktop mode keeps the inline App Center upload/moderation routes.
import { APP_PACKAGE_LIMITS, findBuiltinApp } from "../../shared/apps.js";
import { AppPackageError, parseAppPackage, safeAppPath } from "./package.js";
import { AppStoreError, buildAppCatalog } from "./store.js";
import { AppStorageError } from "./storage.js";
import { localOfficialCatalog } from "./official.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const APP_CSP =
  "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; " +
  "connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors *";

function json(response, status, body) {
  response.writeHead(status, {
    ...CORS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  return response.end(JSON.stringify(body));
}

function requestOrigin(request) {
  const proto =
    String(request?.headers?.["x-forwarded-proto"] ?? "")
      .split(",")[0]
      .trim() || (request?.socket?.encrypted ? "https" : "http");
  const host = request?.headers?.["x-forwarded-host"] || request?.headers?.host;
  return host ? `${proto}://${host}` : "";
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
  officialApps = null,
  userStorage = null,
  isOfficialRequest = null,
  publicUrl = null,
  onChange = null,
  log = null,
} = {}) {
  const localMutations = !accounts && Boolean(allowLocal);

  const actorOf = (request) => {
    if (!localMutations || !allowLocal?.(request))
      return {
        error: 403,
        code: "modo-local",
        message: "A publicação só está disponível na máquina do servidor.",
      };
    return { actor: { id: "local", name: "Local", username: "local" }, manager: true };
  };

  const changed = (action, id) => {
    try {
      onChange?.({ action, id });
    } catch {
      /* a broadcast failure must not fail the write */
    }
  };

  async function appUser(request, { optional = false } = {}) {
    if (!accounts) {
      if (allowLocal?.(request))
        return {
          actor: { id: "local", name: "Local", username: "local" },
        };
      if (optional) return null;
      return {
        error: 403,
        code: "modo-local",
        message: "Só a máquina do servidor pode avaliar ou denunciar neste modo.",
      };
    }
    const auth = String(request.headers.authorization ?? "");
    const token = auth.startsWith("Bearer ")
      ? auth.slice("Bearer ".length).trim()
      : "";
    if (!token) {
      if (optional) return null;
      return {
        error: 401,
        code: "nao-autenticado",
        message: "Entre com sua conta para avaliar ou denunciar aplicativos.",
      };
    }
    const profile = accounts.profileByAccess
      ? await accounts.profileByAccess(token)
      : (await accounts.socketByAccess?.(token))?.conta;
    if (!profile?.id) {
      if (optional) return null;
      return {
        error: 403,
        code: "conta-necessaria",
        message: "Entre com uma conta para avaliar ou denunciar aplicativos.",
      };
    }
    const displayName = profile.exibicao ?? profile.usuario ?? "Usuário";
    return {
      actor: {
        id: profile.id,
        name: displayName,
        displayName,
        username: profile.usuario ?? "",
      },
    };
  }

  const errorResponse = (response, error) => {
    if (
      error instanceof AppPackageError ||
      error instanceof AppStoreError ||
      error instanceof AppStorageError
    ) {
      const status =
        error.code === "too-large"
          ? 413
          : error.code === "not-found"
            ? 404
            : error.code === "pending" ||
                error.code === "limit" ||
                error.code === "exists" ||
                error.code === "conflict" ||
                error.code === "not-suspended"
              ? 409
              : error.code === "forbidden" || error.code === "banned"
                ? 403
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

    if (path === "/api/apps/official" && request.method === "GET") {
      if (isOfficialRequest?.(request)) {
        const origin =
          publicUrl?.(request) || requestOrigin(request);
        return json(response, 200, localOfficialCatalog(store, origin)) && true;
      }
      try {
        const catalog = await officialApps?.getCatalog({
          force: url.searchParams.get("refresh") === "1",
        });
        return (
          json(
            response,
            200,
            catalog ?? { version: 1, revision: 0, server: [], community: [] },
          ) && true
        );
      } catch {
        return (
          json(response, 502, {
            erro: "Não foi possível carregar o catálogo oficial.",
            codigo: "official-unavailable",
          }) && true
        );
      }
    }

    const storageMatch =
      /^\/api\/apps\/storage\/([a-z0-9-]{2,32})\/([A-Za-z0-9._-]{1,64})$/.exec(
        path,
      );
    if (storageMatch) {
      const appId = storageMatch[1];
      const key = storageMatch[2];
      if (!["GET", "PUT", "DELETE"].includes(request.method)) {
        return json(response, 405, {
          erro: "Método não permitido.",
          codigo: "metodo",
        }) && true;
      }
      const auth = await appUser(request);
      if (auth.error)
        return (
          json(response, auth.error, {
            erro: auth.message,
            codigo: auth.code,
          }) && true
        );
      if (!userStorage)
        return json(response, 503, {
          erro: "O armazenamento de usuário não está disponível neste servidor.",
          codigo: "storage-unavailable",
        }) && true;
      try {
        if (request.method === "GET") {
          const found = await userStorage.get(auth.actor.id, appId, key);
          return (
            json(response, 200, {
              key,
              value: found ? found.value : null,
              updatedAt: found?.updatedAt ?? null,
            }) && true
          );
        }
        if (request.method === "PUT") {
          const body = await readJson(request, 128 * 1024);
          if (!body || typeof body !== "object" || !("value" in body))
            throw new AppStorageError("invalid", "Informe o campo value.");
          const saved = await userStorage.set(
            auth.actor.id,
            appId,
            key,
            body.value,
          );
          return (
            json(response, 200, {
              key,
              saved: true,
              updatedAt: saved.updatedAt ?? null,
            }) && true
          );
        }
        const removed = await userStorage.remove(auth.actor.id, appId, key);
        return json(response, 200, { key, removed: Boolean(removed) }) && true;
      } catch (error) {
        if (error instanceof AppStorageError)
          return errorResponse(response, error) && true;
        if (error?.code === "too-large" || error?.code === "invalid")
          return errorResponse(
            response,
            new AppStorageError(error.code, error.message),
          ) && true;
        return errorResponse(response, error) && true;
      }
    }

    if (path === "/api/apps/recent" && request.method === "GET") {
      const usage = store.recentUsage?.() ?? [];
      const needsOfficial = usage.some(
        (item) =>
          !findBuiltinApp(item.appId) && !store.findPublic(item.appId),
      );
      if (needsOfficial && officialApps?.getCatalog) {
        try {
          await officialApps.getCatalog();
        } catch {
          /* provider unavailable: keep the local recent apps */
        }
      }
      const apps = [];
      for (const item of usage) {
        const id = item.appId;
        if (store.isSuspended?.(id)) continue;
        const builtin = findBuiltinApp(id);
        if (builtin) {
          apps.push({
            ...builtin,
            description: "",
            source: "builtin",
            scope: "server",
            rating: store.ratingSummary?.(id) ?? { average: 0, count: 0 },
            lastUsedAt: item.at ?? null,
          });
          continue;
        }
        const local = store.findPublic(id);
        if (local) {
          apps.push({ ...local, lastUsedAt: item.at ?? null });
          continue;
        }
        const official = officialApps?.findApp?.(id);
        if (official) {
          const scope = official.scope === "server" ? "server" : "community";
          apps.push({
            ...official,
            scope,
            source:
              scope === "server" ? "official-server" : "official-community",
            lastUsedAt: item.at ?? null,
          });
        }
      }
      return json(response, 200, { apps }) && true;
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

    const reviewsMatch = /^\/api\/apps\/([a-z0-9-]{2,32})\/reviews$/.exec(path);
    if (reviewsMatch) {
      const appId = reviewsMatch[1];
      if (request.method === "GET") {
        if (!store.isKnownApp(appId))
          return json(response, 404, {
            erro: "Aplicativo não encontrado.",
            codigo: "not-found",
          }) && true;
        const viewer = await appUser(request, { optional: true });
        return (
          json(
            response,
            200,
            store.reviewsFor(appId, viewer?.actor?.id ?? null),
          ) && true
        );
      }
      if (request.method === "POST") {
        const auth = await appUser(request);
        if (auth.error)
          return (
            json(response, auth.error, {
              erro: auth.message,
              codigo: auth.code,
            }) && true
          );
        if (!store.isKnownApp(appId))
          return json(response, 404, {
            erro: "Aplicativo não encontrado.",
            codigo: "not-found",
          }) && true;
        try {
          const body = await readJson(request, 8 * 1024);
          const result = await store.submitReview(appId, auth.actor, body);
          changed("rated", appId);
          return (
            json(response, 200, {
              ...store.reviewsFor(appId, auth.actor.id),
              review: result.review,
              updated: result.updated,
            }) && true
          );
        } catch (error) {
          return errorResponse(response, error) && true;
        }
      }
      return json(response, 404, {
        erro: "Não encontrado.",
        codigo: "nao-encontrado",
      }) && true;
    }

    const reportsMatch = /^\/api\/apps\/([a-z0-9-]{2,32})\/reports$/.exec(path);
    if (reportsMatch && request.method === "POST") {
      const auth = await appUser(request);
      if (auth.error)
        return (
          json(response, auth.error, {
            erro: auth.message,
            codigo: auth.code,
          }) && true
        );
      const appId = reportsMatch[1];
      if (!store.isKnownApp(appId))
        return json(response, 404, {
          erro: "Aplicativo não encontrado.",
          codigo: "not-found",
        }) && true;
      try {
        const body = await readJson(request, 8 * 1024);
        const result = await store.reportApp(appId, auth.actor, body);
        return (
          json(response, result.updated ? 200 : 201, result) && true
        );
      } catch (error) {
        return errorResponse(response, error) && true;
      }
    }

    if (!localMutations) {
      if (path === "/api/apps" || path.startsWith("/api/apps/")) {
        return (
          json(response, 404, {
            erro: "Não encontrado.",
            codigo: "nao-encontrado",
          }) && true
        );
      }
      return false;
    }

    if (path === "/api/apps/submissions" && request.method === "GET") {
      const auth = actorOf(request);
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
      const auth = actorOf(request);
      if (auth.error)
        return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
      try {
        const bytes = await readBytes(
          request,
          APP_PACKAGE_LIMITS.maxPackageBytes,
        );
        const parsed = await parseAppPackage(bytes);
        const result = await store.submit(parsed, auth.actor, {
          autoApprove: true,
          scope: "server",
          zipBytes: bytes,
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
        const auth = actorOf(request);
        if (auth.error)
          return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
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
        const auth = actorOf(request);
        if (auth.error)
          return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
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
        const auth = actorOf(request);
        if (auth.error)
          return json(response, auth.error, { erro: auth.message, codigo: auth.code }) && true;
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
