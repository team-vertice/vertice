// Developer panel: standalone HTTP server (own port) using the same Vértice
// accounts as the main server. Developers request access, submit/update or
// request removal of apps; administrators review developer requests and app
// requests, download ZIPs, test in a sandbox and approve/reject.
import http from "node:http";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { APP_PACKAGE_LIMITS } from "../../shared/apps.js";
import { AppPackageError, parseAppPackage, safeAppPath } from "../apps/package.js";
import { AppStoreError } from "../apps/store.js";
import { DeveloperStoreError } from "./store.js";
import { PAGE } from "./page.js";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const SESSION_COOKIE = "vertice_developer";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const CENTRAL_PENDING_TTL_MS = 5 * 60 * 1000;

const PREVIEW_CSP =
  "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; " +
  "connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

function hostName(header) {
  const host = String(header ?? "").toLowerCase();
  return host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.replace(/:\d+$/, "");
}

function parseCookies(header) {
  const result = {};
  for (const part of String(header ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

function json(response, status, body, extraHeaders = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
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

function requestOrigin(request) {
  const proto =
    String(request.headers["x-forwarded-proto"] ?? "")
      .split(",")[0]
      .trim() || (request.socket?.encrypted ? "https" : "http");
  const host = request.headers["x-forwarded-host"] || request.headers.host;
  return host ? `${proto}://${host}` : null;
}

function centralProvider(payload) {
  let origin = null;
  try {
    origin = new URL(payload?.iss).origin;
  } catch {
    origin = null;
  }
  return `vertice:${payload?.iss_id || origin || ""}`;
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

function errorStatus(error) {
  if (error instanceof AppPackageError || error instanceof AppStoreError) {
    switch (error.code) {
      case "too-large":
        return 413;
      case "not-found":
        return 404;
      case "forbidden":
        return 403;
      case "pending":
      case "exists":
      case "limit":
      case "disabled":
      case "approved":
      case "not-pending":
      case "conflict":
      case "not-suspended":
        return 409;
      default:
        return 400;
    }
  }
  if (error instanceof DeveloperStoreError) {
    switch (error.code) {
      case "forbidden":
      case "banned":
        return 403;
      case "not-found":
        return 404;
      case "pending":
      case "approved":
      case "conflict":
      case "not-approved":
        return 409;
      default:
        return 400;
    }
  }
  return null;
}

export function createDeveloperPanel({
  accounts = null,
  appStore = null,
  developerStore = null,
  audit = null,
  log = null,
  version = "unknown",
  allowedHosts = [],
  onCatalogChange = null,
  central = null,
  now = Date.now,
  page = PAGE,
} = {}) {
  if (!accounts || !appStore || !developerStore)
    throw new Error(
      "createDeveloperPanel requires accounts, appStore and developerStore.",
    );
  const hosts = new Set([
    ...LOCAL_HOSTS,
    ...allowedHosts.map((host) => String(host).toLowerCase()),
  ]);
  const sessions = new Map();
  const pendingCentralLogins = new Map();
  const connections = new Set();
  let server = null;
  let cleanupTimer = null;
  const previewSecret = randomBytes(32);
  const centralAvailable = () =>
    Boolean(
      central?.flow &&
        central?.hostIdentity?.serverId &&
        typeof central.baseUrl === "function" &&
        typeof central.issuerAllowed === "function" &&
        typeof central.verifyToken === "function" &&
        typeof accounts.panelCentralLogin === "function" &&
        typeof accounts.centralLink === "function",
    );
  const centralUnavailable = (response) =>
    json(response, 503, {
      erro: "Login com Vértice não está disponível neste servidor.",
      codigo: "central-indisponivel",
    });
  function cleanupCentralPending() {
    const current = now();
    for (const [token, item] of pendingCentralLogins)
      if (item.expiresAt <= current) pendingCentralLogins.delete(token);
  }
  async function exchangeCentralCode(pending, code) {
    const exchange = await fetch(
      new URL("/api/central/token", pending.centralUrl).href,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          verifier: pending.verifier,
          target: pending.serverId,
        }),
        signal: AbortSignal.timeout(5000),
      },
    );
    const result = await exchange.json().catch(() => ({}));
    if (!exchange.ok)
      throw new Error(result.error ?? `HTTP ${exchange.status}`);
    if (!result.token)
      throw new Error("O servidor oficial não retornou o token de vínculo.");
    return result.token;
  }
  const previewTokenFor = (requestId) =>
    createHmac("sha256", previewSecret)
      .update(String(requestId))
      .digest("base64url")
      .slice(0, 32);
  const validPreviewToken = (requestId, token) => {
    const expected = previewTokenFor(requestId);
    const given = String(token ?? "");
    if (given.length !== expected.length) return false;
    try {
      return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
    } catch {
      return false;
    }
  };

  const ipOf = (request) =>
    request.socket?.remoteAddress ??
    String(request.headers["x-forwarded-for"] ?? "").split(",")[0].trim() ??
    "?";

  const isAdminProfile = (profile) =>
    Boolean(
      profile &&
        (profile.dono ||
          profile.owner ||
          (profile.permissoes ?? profile.permissions ?? []).includes(
            "administrador",
          )),
    );

  const actorOf = (profile) => ({
    id: profile.id,
    name:
      profile.exibicao ?? profile.displayName ?? profile.usuario ?? profile.userName ?? "Conta",
    username: profile.usuario ?? profile.userName ?? "",
    email: profile.email ?? null,
  });

  const notifyCatalog = (action, id) => {
    try {
      onCatalogChange?.({ action, id });
    } catch {
      /* a catalog notification failure must not fail the panel action */
    }
  };

  function sessionCookie(request, token, maxAgeSeconds) {
    const secure =
      request.socket?.encrypted ||
      String(request.headers["x-forwarded-proto"] ?? "")
        .split(",")[0]
        .trim() === "https";
    return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${
      secure ? "; Secure" : ""
    }`;
  }

  function tokenOf(request) {
    return parseCookies(request.headers.cookie)[SESSION_COOKIE] ?? "";
  }

  async function sessionOf(request) {
    const token = tokenOf(request);
    if (!token) return null;
    const entry = sessions.get(token);
    if (!entry) return null;
    if (entry.expiresAt <= now()) {
      sessions.delete(token);
      return null;
    }
    const profile = await accounts.profileById(entry.accountId);
    if (!profile?.id) {
      sessions.delete(token);
      return null;
    }
    const admin = isAdminProfile(profile);
    const developer = developerStore.get(profile.id);
    return {
      token,
      accountId: profile.id,
      profile,
      actor: actorOf(profile),
      admin,
      developer,
      canSubmit: admin || Boolean(developer?.canSubmit),
      scope: admin ? "server" : "community",
    };
  }

  function sessionPayload(session) {
    return {
      authenticated: true,
      version,
      account: {
        id: session.accountId,
        username: session.actor.username,
        displayName: session.actor.name,
        email: session.profile.email ?? null,
        isAdmin: session.admin,
      },
      developer: session.developer,
      canSubmit: session.canSubmit,
      scope: session.scope,
    };
  }

  function requireSession(session, response) {
    if (session) return true;
    json(response, 401, {
      erro: "Entre com a sua conta do servidor.",
      codigo: "nao-autenticado",
    });
    return false;
  }

  function requireAdmin(session, response) {
    if (session?.admin) return true;
    json(response, 403, {
      erro: "Você não tem permissão de administrador.",
      codigo: "sem-permissao",
    });
    return false;
  }

  function requireDeveloper(session, response) {
    if (session?.canSubmit) return true;
    const developer = session?.developer ?? null;
    const effective = developer?.effectiveStatus ?? developer?.status ?? "";
    let erro =
      "Você precisa ser um desenvolvedor aprovado para enviar aplicativos.";
    let codigo = "developer-required";
    if (effective === "banned") {
      erro = "Sua conta de desenvolvedor está banida.";
      codigo = "developer-banned";
    } else if (effective === "timeout") {
      erro = `Seu acesso de desenvolvedor está suspenso até ${new Date(
        Number(developer.timeoutUntil),
      ).toLocaleString("pt-BR")}.`;
      codigo = "developer-timeout";
    } else if (effective === "pending") {
      erro = "Sua solicitação de desenvolvedor ainda está pendente.";
      codigo = "developer-pending";
    }
    json(response, 403, { erro, codigo });
    return false;
  }

  function createPanelSession(profile) {
    const token = randomBytes(32).toString("base64url");
    sessions.set(token, {
      accountId: profile.id,
      expiresAt: now() + SESSION_TTL_MS,
    });
    const admin = isAdminProfile(profile);
    const developer = developerStore.get(profile.id);
    return {
      token,
      payload: {
        authenticated: true,
        version,
        account: {
          id: profile.id,
          username: profile.usuario,
          displayName: profile.exibicao ?? profile.usuario,
          email: profile.email ?? null,
          isAdmin: admin,
        },
        developer,
        canSubmit: admin || Boolean(developer?.canSubmit),
        scope: admin ? "server" : "community",
      },
    };
  }

  function sendPanelSession(response, request, profile, logLine) {
    const { token, payload } = createPanelSession(profile);
    log?.info?.("developer", logLine ?? `developer panel login: ${profile.usuario}`);
    return json(response, 200, payload, {
      "Set-Cookie": sessionCookie(request, token, SESSION_TTL_MS / 1000),
    });
  }

  function centralFailure(response, error, fallback) {
    const status = Number(error?.status);
    const code = Number.isInteger(status) && status >= 400 && status < 600
      ? status
      : 502;
    const message =
      code >= 500
        ? "Não consegui falar com o servidor oficial do Vértice. Tente de novo."
        : code === 403
          ? "Este servidor não confia no provedor oficial de contas."
          : "O vínculo com o Vértice é inválido ou expirou. Tente de novo.";
    return json(response, code, {
      erro: message || fallback,
      codigo: "central",
    });
  }

  async function handle(request, response) {
    if (!hosts.has("*") && !hosts.has(hostName(request.headers.host))) {
      log?.warning?.("developer", "request refused: Host not allowed", {
        host: request.headers.host,
        ip: ipOf(request),
      });
      return json(response, 403, {
        erro: "Host não permitido.",
        codigo: "host-nao-permitido",
      });
    }
    const url = new URL(request.url, "http://developer");
    const { pathname } = url;
    const method = request.method;
    const mutating = method !== "GET" && method !== "HEAD";
    if (mutating && request.headers["x-vertice-developer"] !== "1")
      return json(response, 403, {
        erro: "Pedido não autorizado.",
        codigo: "nao-autorizado",
      });

    if (method === "GET" && pathname === "/") {
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      return response.end(page);
    }

    if (pathname === "/api/login" && method === "POST") {
      try {
        const body = await readJson(request, 8 * 1024);
        const username = String(body.username ?? "").trim().toLowerCase();
        const password = String(body.password ?? "");
        if (!username || !password)
          return json(response, 400, {
            erro: "Informe usuário e senha.",
            codigo: "invalid",
          });
        const profile = await accounts.panelLogin({
          username,
          password,
          ip: ipOf(request),
        });
        if (!profile?.id)
          return json(response, 401, {
            erro: "Nome ou senha incorretos.",
            codigo: "credencial",
          });
        return sendPanelSession(response, request, profile);
      } catch (error) {
        if (error?.code === "limite")
          return json(response, 429, {
            erro: error.message,
            codigo: "limite",
          });
        if (error?.code === "credencial" || /senha|conta/i.test(String(error?.message ?? "")))
          return json(response, 401, {
            erro: "Nome ou senha incorretos.",
            codigo: "credencial",
          });
        if (error?.code === "invalid")
          return json(response, 400, { erro: error.message, codigo: "invalid" });
        log?.error?.("developer", `login failed: ${error?.message ?? error}`);
        return json(response, 500, {
          erro: "Não consegui entrar agora.",
          codigo: "erro",
        });
      }
    }

    if (pathname === "/api/logout" && method === "POST") {
      const token = tokenOf(request);
      if (token) sessions.delete(token);
      return json(
        response,
        200,
        { ok: true },
        { "Set-Cookie": sessionCookie(request, "", 0) },
      );
    }

    if (pathname === "/api/central/start" && method === "POST") {
      if (!centralAvailable()) return centralUnavailable(response);
      let body;
      try {
        body = await readJson(request, 8 * 1024);
      } catch (error) {
        return json(response, 400, {
          erro: error?.message ?? "Pedido inválido.",
          codigo: error?.code ?? "invalid",
        });
      }
      const centralUrl = central.baseUrl();
      if (!centralUrl || !central.issuerAllowed(centralUrl))
        return json(response, 503, {
          erro: "O provedor oficial de contas não é confiável neste servidor.",
          codigo: "central-indisponivel",
        });
      const origin = requestOrigin(request);
      if (!origin)
        return json(response, 400, {
          erro: "Não consegui determinar o endereço público deste painel.",
          codigo: "invalid",
        });
      const lang = ["pt", "en", "es"].includes(body.lang) ? body.lang : "pt";
      try {
        const started = central.flow.start({
          accountId: null,
          centralUrl,
          serverId: central.hostIdentity.serverId,
          serverOrigin: origin,
          serverName: central.serverName ?? null,
          lang,
          mode: "login",
        });
        return json(response, 200, started);
      } catch (error) {
        log?.error?.("developer", `central start failed: ${error?.message ?? error}`);
        return json(response, 500, {
          erro: "Não consegui iniciar o login com o Vértice.",
          codigo: "central",
        });
      }
    }

    if (pathname === "/api/central/complete" && method === "POST") {
      if (!centralAvailable()) return centralUnavailable(response);
      let body;
      try {
        body = await readJson(request, 8 * 1024);
      } catch (error) {
        return json(response, 400, {
          erro: error?.message ?? "Pedido inválido.",
          codigo: error?.code ?? "invalid",
        });
      }
      const state = String(body.state ?? "").trim();
      const code = String(body.code ?? "").trim();
      if (!state || !code)
        return json(response, 400, {
          erro: "Pedido de login inválido.",
          codigo: "invalid",
        });
      const pending = central.flow.take(state);
      if (!pending)
        return json(response, 410, {
          erro: "O pedido de login com o Vértice expirou. Tente de novo.",
          codigo: "central-expired",
        });
      if (pending.mode !== "login" || pending.accountId)
        return json(response, 400, {
          erro: "Pedido de login inválido.",
          codigo: "invalid",
        });
      if (
        !pending.centralUrl ||
        !central.issuerAllowed(pending.centralUrl)
      )
        return json(response, 503, {
          erro: "O provedor oficial de contas não é confiável neste servidor.",
          codigo: "central-indisponivel",
        });
      let token;
      try {
        token = await exchangeCentralCode(pending, code);
      } catch (error) {
        log?.error?.("developer", `central code exchange failed: ${error?.message ?? error}`);
        return json(response, 502, {
          erro: "Não consegui confirmar o login com o servidor oficial do Vértice. Tente de novo.",
          codigo: "central",
        });
      }
      let payload;
      try {
        payload = await central.verifyToken(token);
      } catch (error) {
        log?.warning?.("developer", `central token rejected: ${error?.message ?? error}`);
        return centralFailure(
          response,
          error,
          "O token do Vértice não foi aceito por este servidor.",
        );
      }
      const provider = centralProvider(payload);
      const ip = ipOf(request);
      let link = null;
      try {
        link = await accounts.centralLink(provider, payload.sub);
      } catch (error) {
        log?.error?.("developer", `central link lookup failed: ${error?.message ?? error}`);
        return json(response, 500, {
          erro: "Não consegui consultar a conta oficial.",
          codigo: "central",
        });
      }
      if (link) {
        try {
          const profile = await accounts.panelCentralLogin({
            provider,
            subject: payload.sub,
            username: payload.username,
            displayName: payload.name,
            avatar: payload.picture ?? null,
            ip,
          });
          if (!profile?.id)
            return json(response, 401, {
              erro: "Não encontrei a conta local vinculada a este Vértice.",
              codigo: "central",
            });
          return sendPanelSession(
            response,
            request,
            profile,
            `developer panel central login: ${profile.usuario}`,
          );
        } catch (error) {
          if (error?.code === "credencial")
            return json(response, 403, {
              erro: error.message ?? "Esta conta está desativada.",
              codigo: "credencial",
            });
          if (error?.code === "limite")
            return json(response, 429, {
              erro: error.message,
              codigo: "limite",
            });
          log?.error?.("developer", `central login failed: ${error?.message ?? error}`);
          return json(response, 500, {
            erro: "Não consegui entrar com a conta oficial.",
            codigo: "central",
          });
        }
      }
      cleanupCentralPending();
      const continuation = randomBytes(32).toString("base64url");
      const expiresAt = now() + CENTRAL_PENDING_TTL_MS;
      pendingCentralLogins.set(continuation, {
        provider,
        subject: payload.sub,
        username: payload.username,
        displayName: payload.name ?? payload.username,
        avatar: payload.picture ?? null,
        expiresAt,
      });
      return json(response, 200, {
        linked: false,
        needsHandle: true,
        continuation,
        suggestedHandle: payload.username ?? "",
        displayName: payload.name ?? payload.username ?? "",
        expiresAt,
      });
    }

    if (pathname === "/api/central/handle" && method === "POST") {
      if (!centralAvailable()) return centralUnavailable(response);
      let body;
      try {
        body = await readJson(request, 8 * 1024);
      } catch (error) {
        return json(response, 400, {
          erro: error?.message ?? "Pedido inválido.",
          codigo: error?.code ?? "invalid",
        });
      }
      const continuation = String(body.continuation ?? "").trim();
      const handle = String(body.handle ?? "")
        .trim()
        .toLowerCase()
        .replace(/^@/, "");
      cleanupCentralPending();
      const pending = continuation
        ? pendingCentralLogins.get(continuation) ?? null
        : null;
      if (!pending)
        return json(response, 410, {
          erro: "O pedido de login com o Vértice expirou. Tente de novo.",
          codigo: "central-expired",
        });
      if (!/^[a-z0-9_.-]{3,20}$/.test(handle))
        return json(response, 400, {
          erro: "Use um @ de 3 a 20 caracteres, com letras, números, ponto, hífen ou sublinhado.",
          codigo: "invalid",
          needsHandle: true,
        });
      try {
        const profile = await accounts.panelCentralLogin({
          provider: pending.provider,
          subject: pending.subject,
          username: pending.username,
          displayName: pending.displayName,
          avatar: pending.avatar,
          handle,
          ip: ipOf(request),
        });
        if (!profile?.id)
          return json(response, 401, {
            erro: "Não consegui criar a conta local.",
            codigo: "central",
          });
        pendingCentralLogins.delete(continuation);
        return sendPanelSession(
          response,
          request,
          profile,
          `developer panel central login: ${profile.usuario}`,
        );
      } catch (error) {
        if (error?.code === "conflito")
          return json(response, 409, {
            erro:
              error.message ??
              "Esse @ já está em uso neste servidor. Escolha outro.",
            codigo: "conflito",
            needsHandle: true,
          });
        if (error?.code === "validacao")
          return json(response, 400, {
            erro: error.message ?? "Nome de usuário inválido.",
            codigo: "invalid",
            needsHandle: true,
          });
        if (error?.code === "credencial")
          return json(response, 403, {
            erro: error.message ?? "Esta conta está desativada.",
            codigo: "credencial",
          });
        if (error?.code === "limite")
          return json(response, 429, {
            erro: error.message,
            codigo: "limite",
          });
        log?.error?.("developer", `central handle login failed: ${error?.message ?? error}`);
        return json(response, 500, {
          erro: "Não consegui entrar com a conta oficial.",
          codigo: "central",
        });
      }
    }

    const session = await sessionOf(request);

    if (pathname === "/api/session" && method === "GET") {
      if (!requireSession(session, response)) return;
      return json(response, 200, sessionPayload(session));
    }

    if (pathname === "/api/developer/request" && method === "POST") {
      if (!requireSession(session, response)) return;
      try {
        const body = await readJson(request);
        const developer = await developerStore.request(session.actor, body);
        return json(response, 200, {
          developer,
          ...sessionPayload({
            ...session,
            developer,
            canSubmit: Boolean(developer?.canSubmit),
          }),
        });
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    if (
      pathname === "/api/developer/profile" &&
      (method === "PUT" || method === "PATCH")
    ) {
      if (!requireSession(session, response)) return;
      try {
        const body = await readJson(request);
        const developer = await developerStore.updateProfile(
          session.accountId,
          session.actor,
          body,
        );
        return json(response, 200, {
          developer,
          ...sessionPayload({
            ...session,
            developer,
            canSubmit: session.admin || Boolean(developer?.canSubmit),
          }),
        });
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    if (pathname === "/api/apps" && method === "GET") {
      if (!requireSession(session, response)) return;
      return json(response, 200, {
        ...sessionPayload(session),
        apps: session.canSubmit
          ? appStore.appsForAccount(session.accountId)
          : [],
        requests: appStore.requestsForAccount(session.accountId),
      });
    }

    if (pathname === "/api/apps" && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireDeveloper(session, response)) return;
      try {
        const bytes = await readBytes(
          request,
          APP_PACKAGE_LIMITS.maxPackageBytes,
        );
        const parsed = await parseAppPackage(bytes);
        const requestView = await appStore.submitRequest(
          parsed,
          session.actor,
          {
            kind: "publish",
            scope: session.scope,
            zipBytes: bytes,
          },
        );
        return json(response, 202, { request: requestView });
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    const updateMatch = /^\/api\/apps\/([a-z0-9-]{2,32})\/update$/.exec(
      pathname,
    );
    if (updateMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireDeveloper(session, response)) return;
      try {
        const bytes = await readBytes(
          request,
          APP_PACKAGE_LIMITS.maxPackageBytes,
        );
        const parsed = await parseAppPackage(bytes);
        if (parsed.manifest.id !== updateMatch[1])
          return json(response, 400, {
            erro: "O id do manifesto precisa ser igual ao do app atualizado.",
            codigo: "invalid",
          });
        const requestView = await appStore.submitRequest(
          parsed,
          session.actor,
          {
            kind: "update",
            scope: session.scope,
            zipBytes: bytes,
          },
        );
        return json(response, 202, { request: requestView });
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    const reportReviewMatch =
      /^\/api\/apps\/([a-z0-9-]{2,32})\/reviews\/([^/]{1,64})\/report$/.exec(
        pathname,
      );
    if (reportReviewMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireDeveloper(session, response)) return;
      const appId = reportReviewMatch[1];
      const reviewId = decodeURIComponent(reportReviewMatch[2]);
      try {
        if (
          !session.admin &&
          !appStore
            .appsForAccount(session.accountId)
            .some((app) => app.id === appId)
        )
          return json(response, 403, {
            erro: "Você só pode denunciar avaliações dos seus aplicativos.",
            codigo: "forbidden",
          });
        const body = await readJson(request, 8 * 1024);
        const result = await appStore.reportReview(appId, reviewId, session.actor, {
          reason: String(body.reason ?? ""),
        });
        return json(response, result.updated ? 200 : 201, result);
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    const removeMatch = /^\/api\/apps\/([a-z0-9-]{2,32})\/remove$/.exec(
      pathname,
    );
    if (removeMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireDeveloper(session, response)) return;
      try {
        const result = await appStore.requestRemoval(
          removeMatch[1],
          session.actor,
        );
        notifyCatalog("disabled", removeMatch[1]);
        return json(response, 202, result);
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    const cancelMatch = /^\/api\/requests\/([0-9a-f-]{36})\/cancel$/.exec(
      pathname,
    );
    if (cancelMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      try {
        const result = await appStore.cancelRequest(
          cancelMatch[1],
          session.actor,
          { canManage: session.admin },
        );
        if (result.reactivated)
          notifyCatalog("enabled", result.request.appId);
        return json(response, 200, result);
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    const downloadMatch = /^\/api\/requests\/([0-9a-f-]{36})\/download$/.exec(
      pathname,
    );
    if (downloadMatch && method === "GET") {
      if (!requireSession(session, response)) return;
      const requestView = appStore.getRequest(downloadMatch[1]);
      if (!requestView)
        return json(response, 404, {
          erro: "Solicitação não encontrada.",
          codigo: "not-found",
        });
      if (!session.admin && requestView.author?.id !== session.accountId)
        return json(response, 403, {
          erro: "Você não pode baixar esta solicitação.",
          codigo: "forbidden",
        });
      const zip = await appStore.openRequestZip(downloadMatch[1]);
      if (!zip)
        return json(response, 404, {
          erro: "Esta solicitação não tem pacote ZIP.",
          codigo: "not-found",
        });
      response.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Length": zip.bytes.length,
        "Content-Disposition": `attachment; filename="${zip.filename.replace(/[^A-Za-z0-9._-]/g, "_")}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      return response.end(zip.bytes);
    }

    if (pathname === "/api/admin/requests" && method === "GET") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      const status = url.searchParams.get("status") || null;
      const requests = appStore.allRequests({ status }).map((item) => ({
        ...item,
        previewToken: item.hasPackage ? previewTokenFor(item.id) : null,
        developer: item.author?.id
          ? developerStore.get(item.author.id)
          : null,
      }));
      return json(response, 200, { requests });
    }

    const adminApproveMatch = /^\/api\/admin\/requests\/([0-9a-f-]{36})\/approve$/.exec(
      pathname,
    );
    if (adminApproveMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      try {
        const body = await readJson(request);
        const result = await appStore.approveRequest(
          adminApproveMatch[1],
          session.actor,
          String(body.note ?? ""),
        );
        if (result.action === "removed") {
          notifyCatalog("removed", result.request.appId);
        } else {
          notifyCatalog(result.action, result.request.appId);
          if (result.reactivated)
            notifyCatalog("reactivated", result.request.appId);
        }
        return json(response, 200, result);
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    const adminRejectMatch = /^\/api\/admin\/requests\/([0-9a-f-]{36})\/reject$/.exec(
      pathname,
    );
    if (adminRejectMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      try {
        const body = await readJson(request);
        const result = await appStore.rejectRequest(
          adminRejectMatch[1],
          session.actor,
          String(body.reason ?? ""),
        );
        if (result.reactivated)
          notifyCatalog("enabled", result.request.appId);
        return json(response, 200, result);
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    if (pathname === "/api/admin/apps" && method === "GET") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      return json(response, 200, { apps: appStore.adminApps() });
    }

    if (pathname === "/api/admin/reports" && method === "GET") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      const reports = [];
      for (const app of appStore.adminApps()) {
        for (const report of app.reports ?? []) {
          reports.push({
            id: report.id,
            type: "app",
            appId: app.id,
            appName: app.name,
            appIcon: app.icon,
            appColor: app.color,
            status: report.status,
            reason: report.reason,
            reporter: {
              name: report.displayName || report.userName || "",
              username: report.userName || "",
            },
            review: null,
            createdAt: report.createdAt ?? null,
            updatedAt: report.updatedAt ?? null,
            resolvedAt: report.resolvedAt ?? null,
            resolvedBy: report.resolvedBy ?? null,
          });
        }
        const reviewsById = new Map(
          (app.reviews ?? []).map((review) => [review.id, review]),
        );
        for (const report of app.reviewReports ?? []) {
          const review = reviewsById.get(report.reviewId) ?? null;
          reports.push({
            id: report.id,
            type: "review",
            appId: app.id,
            appName: app.name,
            appIcon: app.icon,
            appColor: app.color,
            status: report.status,
            reason: report.reason,
            reporter: {
              name: report.reporterName || "",
              username: report.reporterUsername || "",
            },
            review: review
              ? {
                  id: review.id,
                  rating: review.rating,
                  comment: review.comment || "",
                  userName: review.userName || "",
                  displayName:
                    review.displayName || review.userName || "",
                  hidden: Boolean(review.hidden),
                  createdAt: review.createdAt ?? null,
                  updatedAt: review.updatedAt ?? null,
                }
              : null,
            createdAt: report.createdAt ?? null,
            updatedAt: report.updatedAt ?? null,
            resolvedAt: report.resolvedAt ?? null,
            resolvedBy: report.resolvedBy ?? null,
          });
        }
      }
      reports.sort(
        (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0),
      );
      return json(response, 200, { reports });
    }

    const adminAppActionMatch =
      /^\/api\/admin\/apps\/([a-z0-9-]{2,32})\/(suspend|reactivate)$/.exec(
        pathname,
      );
    if (adminAppActionMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      const appId = adminAppActionMatch[1];
      const action = adminAppActionMatch[2];
      try {
        const body = await readJson(request, 8 * 1024);
        if (action === "suspend") {
          const result = await appStore.suspendApp(appId, session.actor, {
            kind: body.kind,
            reason: String(body.reason ?? ""),
          });
          notifyCatalog("suspended", appId);
          return json(response, 200, result);
        }
        const result = await appStore.reactivateApp(
          appId,
          session.actor,
          String(body.note ?? ""),
        );
        notifyCatalog("reactivated", appId);
        return json(response, 200, result);
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    const adminReportMatch =
      /^\/api\/admin\/apps\/([a-z0-9-]{2,32})\/reports\/([0-9a-f-]{36})\/resolve$/.exec(
        pathname,
      );
    if (adminReportMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      try {
        const body = await readJson(request, 8 * 1024);
        const result = await appStore.resolveReport(
          adminReportMatch[1],
          adminReportMatch[2],
          session.actor,
          body.status === "dismissed" ? "dismissed" : "resolved",
        );
        return json(response, 200, result);
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    const adminReviewReportMatch =
      /^\/api\/admin\/apps\/([a-z0-9-]{2,32})\/review-reports\/([^/]{1,64})\/resolve$/.exec(
        pathname,
      );
    if (adminReviewReportMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      const appId = adminReviewReportMatch[1];
      try {
        const body = await readJson(request, 8 * 1024);
        const result = await appStore.resolveReviewReport(
          appId,
          decodeURIComponent(adminReviewReportMatch[2]),
          session.actor,
          {
            status: body.status === "dismissed" ? "dismissed" : "resolved",
            hideReview: body.hideReview === true,
          },
        );
        if (result.hidden) notifyCatalog("rated", appId);
        return json(response, 200, result);
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    if (pathname === "/api/admin/developers" && method === "GET") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      return json(response, 200, {
        developers: developerStore.listAll(),
      });
    }

    const developerActionMatch =
      /^\/api\/admin\/developers\/([^/]{1,64})\/(approve|reject|ban|unban|timeout|untimeout)$/.exec(
        pathname,
      );
    if (developerActionMatch && method === "POST") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      const accountId = decodeURIComponent(developerActionMatch[1]);
      const action = developerActionMatch[2];
      try {
        let developer;
        if (action === "approve") {
          developer = await developerStore.approve(accountId, session.actor);
        } else if (action === "reject") {
          const body = await readJson(request);
          developer = await developerStore.reject(
            accountId,
            session.actor,
            String(body.reason ?? ""),
          );
        } else if (action === "ban") {
          const body = await readJson(request);
          developer = await developerStore.ban(
            accountId,
            session.actor,
            String(body.reason ?? ""),
          );
        } else if (action === "unban") {
          developer = await developerStore.unban(accountId, session.actor);
        } else if (action === "timeout") {
          const body = await readJson(request);
          const hours = Number(body.hours);
          if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 365)
            return json(response, 400, {
              erro: "Informe o timeout em horas (1 a 8760).",
              codigo: "invalid",
            });
          developer = await developerStore.timeout(accountId, session.actor, {
            durationMs: Math.round(hours * 60 * 60 * 1000),
            reason: String(body.reason ?? ""),
          });
        } else if (action === "untimeout") {
          developer = await developerStore.untimeout(accountId, session.actor);
        }
        return json(response, 200, { developer });
      } catch (error) {
        const status = errorStatus(error);
        if (status)
          return json(response, status, {
            erro: error.message,
            codigo: error.code ?? "invalid",
          });
        throw error;
      }
    }

    if (pathname === "/api/admin/audit" && method === "GET") {
      if (!requireSession(session, response)) return;
      if (!requireAdmin(session, response)) return;
      return json(response, 200, {
        events: await (audit?.list?.(500) ?? []),
      });
    }

    if (pathname.startsWith("/preview/") && method === "GET") {
      const match =
        /^\/preview\/([0-9a-f-]{36})\/([A-Za-z0-9_-]{20,64})\/(.+)$/.exec(
          pathname,
        );
      if (!match) {
        response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        return response.end("Forbidden");
      }
      if (!validPreviewToken(match[1], match[2])) {
        response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        return response.end("Forbidden");
      }
      const requestView = appStore.getRequest(match[1]);
      const entry = requestView?.entry;
      if (!requestView?.hasPackage || !entry)
        return response.writeHead(404).end();
      const path = decodePath(match[3]);
      if (!path) return response.writeHead(404).end();
      const file = await appStore.openRequestFile(match[1], path);
      if (!file) return response.writeHead(404).end();
      const textual =
        file.mime.startsWith("text/") ||
        file.mime.endsWith("javascript") ||
        file.mime === "application/json" ||
        file.mime === "image/svg+xml";
      response.writeHead(200, {
        "Content-Type": textual ? `${file.mime}; charset=utf-8` : file.mime,
        "Content-Length": file.size,
        "Content-Security-Policy": PREVIEW_CSP,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Permissions-Policy":
          "camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), clipboard-write=()",
        "Cache-Control": "no-store",
      });
      return response.end(file.bytes);
    }

    return json(response, 404, {
      erro: "Não encontrado.",
      codigo: "nao-encontrado",
    });
  }

  return {
    open({ porta: port, host = "127.0.0.1" }) {
      server = http.createServer((request, response) => {
        handle(request, response).catch((error) => {
          log?.error?.("developer", `panel error: ${error?.stack || error}`);
          if (!response.headersSent)
            json(response, 500, {
              erro: "Erro interno.",
              codigo: "interno",
            });
          else response.end();
        });
      });
      server.on("connection", (connection) => {
        connections.add(connection);
        connection.on("close", () => connections.delete(connection));
      });
      cleanupTimer = setInterval(() => {
        const current = now();
        for (const [token, entry] of sessions)
          if (entry.expiresAt <= current) sessions.delete(token);
        cleanupCentralPending();
      }, 10 * 60 * 1000);
      cleanupTimer.unref?.();
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          const address = server.address();
          const activePort = typeof address === "object" ? address.port : port;
          log?.info?.(
            "developer",
            `developer panel at http://${host}:${activePort}`,
          );
          resolve({ porta: activePort });
        });
      });
    },
    close() {
      if (cleanupTimer) clearInterval(cleanupTimer);
      cleanupTimer = null;
      sessions.clear();
      pendingCentralLogins.clear();
      return new Promise((done) => {
        if (!server) return done();
        for (const connection of connections) connection.destroy();
        server.close(() => done());
      });
    },
  };
}
