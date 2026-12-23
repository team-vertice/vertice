// Administrative panel: a separate port, only for the server owner. Show
// Event registration (live).
// Protections: requires password; only serves local host (against DNS rebinding); actions
// that change something require a header that another page cannot send without
// preflight (against CSRF with the password already saved in the browser).
import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { createBotRoutes } from "./bots.js";
import { BanError, createBans } from "./bans.js";
import { AccountError } from "../accounts/service.js";
import { PAGE } from "./page.js";
import { instanceLanguage } from "../config/language.js";
import { IdentityError } from "../identity.js";
import { ThemeError } from "../themes/store.js";
import { parseThemePackage } from "../themes/package.js";
import { Readable } from "node:stream";
import { compareVersions } from "../../shared/version.js";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
// Visible on every response, including 401: lets an operator check whether the
// container was actually recreated after an update.
const ADMIN_BUILD = "2026-12-14-server3";
const digest = (text) => createHash("sha256").update(String(text)).digest();
const equal = (a, b) => timingSafeEqual(digest(a), digest(b));

function hostName(header) {
  const host = String(header ?? "").toLowerCase();
  // [::1]:8081 → ::1 ; localhost:8081 → localhost
  return host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.replace(/:\d+$/, "");
}

const json = (response, status, body) => {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
};

// Event themes can carry large advanced CSS (with embedded Base64 icons).
const THEME_BODY_LIMIT = 4 * 1024 * 1024;
const THEME_IMPORT_LIMIT = 256 * 1024 * 1024;

async function readJson(request, limit = 32 * 1024) {
  const parts = [];
  let total = 0;
  for await (const part of request) {
    total += part.length;
    if (total > limit) throw new BanError("Corpo grande demais.");
    parts.push(part);
  }
  if (!parts.length) return {};
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new BanError("JSON inválido.");
  }
}

/**
 * @param {object} deps
 * @param {ReturnType<import("./log.js").createLog>} deps.log
 * @param {object|null} [deps.bots] bots module (without it, the tab warns that it is turned off)
 * @param {object|null} [deps.accounts] accounts module (without it, the Users tab is unavailable)
 * @param {() => object[]} [deps.rooms] server rooms, to choose bot channels
 * @param {string} deps.password mandatory: without it the panel will not open
 * @param {string[]} [deps.allowedHosts] plus localhost; "*" accepts any host
 *   (open panel to the network: the password is the only barrier)
 */
export function createAdmin({
  log,
  themes = null,
  bans = createBans(),
  bots = null,
  accounts = null,
  avatarStorage = null,
  avatarMaxMb = 0,
  identity = null,
  rooms = () => [],
  activeRooms = () => 0,
  version = "unknown",
  update = null,
  latestVersion = null,
  onThemeChange = null,
  password,
  user = "admin",
  allowedHosts = [],
}) {
  if (!password) throw new Error("The admin panel requires a password (VERTICE_ADMIN_SENHA).");
  const hosts = new Set([...LOCAL_HOSTS, ...allowedHosts.map((h) => h.toLowerCase())]);
  const connections = new Set();
  // Restart marker for the panel: after an update the process starts again and
  // this timestamp changes even when the image keeps the same version.
  const startedAt = Date.now();
  const updateEnabled = Boolean(update?.url && update?.token);
  let lastUpdateRequest = 0;
  let updateStatusCache = null;
  let updateStatusPending = null;
  const UPDATE_STATUS_TTL = 60_000;
  const themeChanged = () => {
    try {
      onThemeChange?.();
    } catch {
      // A notification failure must not fail the admin save.
    }
  };
  const handleBots = createBotRoutes({
    bots,
    rooms,
    avatarStorage,
    avatarMaxMb,
  });
  let server = null;

  const ipOf = (request) => request.socket.remoteAddress ?? "?";
  const updaterRequest = (path, options = {}, timeoutMs = 3000) =>
    fetch(new URL(path, update.url), {
      ...options,
      headers: {
        Authorization: `Bearer ${update.token}`,
        ...(options.headers ?? {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

  async function latestAvailableVersion() {
    if (typeof latestVersion !== "function") return null;
    try {
      const value = String((await latestVersion()) ?? "")
        .trim()
        .replace(/^v/i, "");
      return value || null;
    } catch {
      return null;
    }
  }

  async function versionUpdateStatus() {
    const latest = await latestAvailableVersion();
    if (!latest)
      return { disponivel: null, versaoDisponivel: null, fonte: "versao" };
    const comparison = compareVersions(latest, version);
    if (comparison === null)
      return { disponivel: null, versaoDisponivel: null, fonte: "versao" };
    return {
      disponivel: comparison > 0,
      versaoDisponivel: comparison > 0 ? latest : null,
      fonte: "versao",
    };
  }

  async function checkUpdateStatus() {
    if (!updateEnabled)
      return { habilitada: false, disponivel: null, versaoDisponivel: null };
    let status = { disponivel: null, versaoDisponivel: null, fonte: null };
    try {
      // Watchtower's /v1/check queries the registry and returns whether the
      // container image has a newer digest. Older configurations only expose
      // update+metrics (404), so compare with the latest release version then.
      const response = await updaterRequest(
        "/v1/check",
        { method: "POST" },
        5000,
      );
      if (response.status === 404) {
        status = await versionUpdateStatus();
      } else if (response.status === 401 || response.status === 403) {
        status = { disponivel: null, versaoDisponivel: null, fonte: "token" };
      } else if (response.ok) {
        const body = await response.json().catch(() => null);
        const containers = Array.isArray(body?.containers)
          ? body.containers
          : null;
        if (containers?.length) {
          const available = containers.some(
            (item) => item && item.update_available === true,
          );
          status = {
            disponivel: available,
            versaoDisponivel: null,
            fonte: "watchtower",
          };
          if (available) {
            const latest = await latestAvailableVersion();
            if (latest && compareVersions(latest, version) === 1)
              status.versaoDisponivel = latest;
          }
        } else {
          status = await versionUpdateStatus();
        }
      } else {
        status = await versionUpdateStatus();
      }
    } catch {
      status = await versionUpdateStatus();
    }
    return {
      habilitada: true,
      ...status,
      verificadoEm: Date.now(),
    };
  }

  async function currentUpdateStatus() {
    const now = Date.now();
    if (updateStatusCache && now < updateStatusCache.expiresAt)
      return updateStatusCache.value;
    if (updateStatusPending) return updateStatusPending;
    updateStatusPending = checkUpdateStatus()
      .then((value) => {
        updateStatusCache = {
          value,
          expiresAt: Date.now() + UPDATE_STATUS_TTL,
        };
        return value;
      })
      .catch(() => ({
        habilitada: updateEnabled,
        disponivel: null,
        versaoDisponivel: null,
        fonte: null,
        verificadoEm: Date.now(),
      }))
      .finally(() => {
        updateStatusPending = null;
      });
    return updateStatusPending;
  }
  const authenticated = (request) => {
    const [kind, value] = String(request.headers.authorization ?? "").split(" ");
    if (kind !== "Basic" || !value) return false;
    const credential = Buffer.from(value, "base64").toString();
    const separator = credential.indexOf(":");
    if (separator < 0) return false;
    // The two comparisons always run: time doesn't tell which one was wrong.
    const correctUser = equal(credential.slice(0, separator), user);
    const correctPassword = equal(credential.slice(separator + 1), password);
    return correctUser && correctPassword;
  };

  function live(request, response) {
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
    response.write("retry: 2000\n\n");
    const stop = log.subscribe((event) => response.write(`data: ${JSON.stringify(event)}\n\n`));
    // Proxies cut silent connection: a comment every 20 s keeps it open.
    const heartbeat = setInterval(() => response.write(": batida\n\n"), 20_000);
    const finish = () => {
      clearInterval(heartbeat);
      stop();
    };
    request.on("close", finish);
    response.on("close", finish);
  }

  async function handle(request, response) {
    response.setHeader("X-Vertice-Admin-Build", ADMIN_BUILD);
    if (!hosts.has("*") && !hosts.has(hostName(request.headers.host))) {
      log.warning("admin", "request refused: Host not allowed", { host: request.headers.host, ip: ipOf(request) });
      return json(response, 403, { erro: "Host não permitido.", codigo: "host-nao-permitido" });
    }
    if (!authenticated(request)) {
      log.warning("admin", "admin login failure", { ip: ipOf(request) });
      response.writeHead(401, { "WWW-Authenticate": 'Basic realm="Vertice painel", charset="UTF-8"' });
      return response.end("Login necessário.");
    }
    const url = new URL(request.url, "http://painel");
    const { pathname } = url;
    const mutating = request.method !== "GET" && request.method !== "HEAD";
    if (mutating && request.headers["x-vertice-admin"] !== "1") return json(response, 403, { erro: "Pedido não autorizado.", codigo: "nao-autorizado" });

    if (request.method === "GET" && pathname === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      // The instance's default language appears on the page without build; the selector
      // stores the choice of the panel user in this browser.
      return response.end(
        PAGE.replace('"__VERTICE_IDIOMA__"', JSON.stringify(instanceLanguage())),
      );
    }
    if (request.method === "GET" && pathname === "/api/logs") {
      const p = url.searchParams;
      return json(response, 200, {
        eventos: log.recent({
          nivel: p.get("nivel") ?? undefined,
          busca: p.get("busca") ?? undefined,
          depoisDe: Number(p.get("depoisDe")) || 0,
          limite: Math.min(Number(p.get("limite")) || 500, 2000),
        }),
      });
    }
    if (request.method === "GET" && pathname === "/api/logs/ao-vivo") return live(request, response);

    if (request.method === "GET" && pathname === "/api/server") {
      return json(response, 200, {
        versao: version,
        iniciadoEm: startedAt,
        salasAtivas: Number(activeRooms()) || 0,
        atualizacao: await currentUpdateStatus(),
        identidade: identity?.get() ?? null,
      });
    }
    if (request.method === "GET" && pathname === "/api/server/identity") {
      if (!identity)
        return json(response, 503, {
          erro: "Identidade do servidor indisponível.",
          codigo: "identidade-indisponivel",
        });
      return json(response, 200, identity.get());
    }
    if (request.method === "PATCH" && pathname === "/api/server/identity") {
      if (!identity)
        return json(response, 503, {
          erro: "Identidade do servidor indisponível.",
          codigo: "identidade-indisponivel",
        });
      let body;
      try {
        body = await readJson(request);
      } catch (cause) {
        if (!(cause instanceof BanError)) throw cause;
        return json(response, 400, {
          erro: cause.message,
          codigo: cause.codigo,
        });
      }
      if (typeof body.name !== "string")
        return json(response, 400, {
          erro: "Informe o nome do servidor.",
          codigo: "nome-invalido",
        });
      const info = identity.setName(body.name);
      log.info("admin", "server identity updated", {
        name: info.name,
      });
      return json(response, 200, info);
    }
    if (
      request.method === "POST" &&
      pathname === "/api/server/identity/icon"
    ) {
      if (!identity)
        return json(response, 503, {
          erro: "Identidade do servidor indisponível.",
          codigo: "identidade-indisponivel",
        });
      const mime = String(request.headers["content-type"] ?? "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      try {
        const info = await identity.saveIcon({
          stream: request,
          mime,
          declaredSize: Number(request.headers["content-length"]) || undefined,
          maxMb: Math.min(
            5,
            Number(avatarMaxMb) > 0 ? Number(avatarMaxMb) : 5,
          ),
        });
        log.info("admin", "server icon updated", { icon: info.icon });
        return json(response, 201, info);
      } catch (error) {
        const status =
          error instanceof IdentityError
            ? error.code === "tamanho"
              ? 413
              : error.code === "storage"
                ? 503
                : 400
            : 500;
        return json(response, status, {
          erro: error.message,
          codigo: error.code ?? "interno",
        });
      }
    }
    if (
      request.method === "DELETE" &&
      pathname === "/api/server/identity/icon"
    ) {
      if (!identity)
        return json(response, 503, {
          erro: "Identidade do servidor indisponível.",
          codigo: "identidade-indisponivel",
        });
      const info = await identity.removeIcon();
      log.info("admin", "server icon removed", {});
      return json(response, 200, info);
    }
    if (request.method === "POST" && pathname === "/api/server/update") {
      if (!updateEnabled)
        return json(response, 503, {
          erro: "Atualização pelo painel não está configurada.",
          codigo: "atualizacao-indisponivel",
        });
      if (Date.now() - lastUpdateRequest < 60_000)
        return json(response, 429, {
          erro: "Já existe uma atualização em andamento.",
          codigo: "atualizacao-em-andamento",
        });
      // Confirm the sidecar is up and accepts the token before promising an
      // update. A 404 means only metrics are off; the update API is still up.
      let health;
      try {
        health = await updaterRequest("/v1/metrics");
      } catch {
        return json(response, 502, {
          erro: "Atualizador indisponível.",
          codigo: "atualizador-indisponivel",
        });
      }
      if (health.status === 401 || health.status === 403)
        return json(response, 502, {
          erro: "Atualizador recusou o token.",
          codigo: "atualizador-token",
        });
      await health.text().catch(() => "");
      if (!health.ok && health.status !== 404)
        return json(response, 502, {
          erro: "Atualizador indisponível.",
          codigo: "atualizador-indisponivel",
        });
      lastUpdateRequest = Date.now();
      log.info("admin", "server update requested", {
        ip: ipOf(request),
        versao: version,
      });
      // The response must leave before Watchtower replaces this container.
      setTimeout(() => {
        updaterRequest("/v1/update", { method: "POST" }).catch(() => {});
      }, 250);
      return json(response, 202, { ok: true, versao: version });
    }

    if (themes && pathname === "/api/themes" && request.method === "GET")
      return json(response, 200, await themes.listAll());
    if (themes && pathname === "/api/themes" && request.method === "POST") {
      try {
        const input = await readJson(request, THEME_BODY_LIMIT);
        const theme = await themes.createTheme(input);
        themeChanged();
        return json(response, 201, { theme });
      } catch (error) {
        return json(response, 400, { erro: error.message, codigo: error.code ?? "invalid" });
      }
    }
    if (themes && pathname === "/api/themes/import" && request.method === "POST") {
      try {
        const chunks = [];
        let total = 0;
        for await (const chunk of request) {
          total += chunk.length;
          if (total > THEME_IMPORT_LIMIT)
            return json(response, 413, {
              erro: "Arquivo de tema grande demais.",
              codigo: "too-large",
            });
          chunks.push(chunk);
        }
        const parsed = await parseThemePackage(Buffer.concat(chunks));
        const created = await themes.createTheme({
          name: parsed.name,
          theme: parsed.theme,
        });
        try {
          const uploads = [];
          if (parsed.backgroundAsset) {
            const asset = parsed.backgroundAsset;
            uploads.push(
              themes.saveThemeAsset(created.id, {
                kind: "background",
                stream: Readable.from([Buffer.from(asset.bytes)]),
                mime: asset.mime,
                declaredSize: asset.bytes.length,
              }),
            );
          }
          for (const [slot, asset] of Object.entries(parsed.soundAssets ?? {})) {
            uploads.push(
              themes.saveThemeAsset(created.id, {
                kind: "sound",
                slot,
                stream: Readable.from([Buffer.from(asset.bytes)]),
                mime: asset.mime,
                declaredSize: asset.bytes.length,
              }),
            );
          }
          for (const [index, asset] of (parsed.advancedAssets ?? []).entries()) {
            if (!asset) continue;
            uploads.push(
              themes.saveThemeAsset(created.id, {
                kind: "advanced",
                slot: String(index),
                stream: Readable.from([Buffer.from(asset.bytes)]),
                mime: asset.mime,
                declaredSize: asset.bytes.length,
              }),
            );
          }
          const results = await Promise.allSettled(uploads);
          const failure = results.find((result) => result.status === "rejected");
          if (failure) throw failure.reason;
        } catch (error) {
          await themes.deleteTheme(created.id).catch(() => undefined);
          throw error;
        }
        themeChanged();
        return json(response, 201, { theme: created });
      } catch (error) {
        const status =
          error instanceof ThemeError && error.code === "too-large"
            ? 413
            : 400;
        return json(response, status, {
          erro: error.message || "Não consegui importar o tema.",
          codigo: error.code ?? "invalid",
        });
      }
    }
    const themeDuplicate = /^\/api\/themes\/([^/]+)\/duplicate$/.exec(pathname);
    if (themes && themeDuplicate && request.method === "POST") {
      try {
        const input = await readJson(request).catch(() => ({}));
        const theme = await themes.duplicateTheme(themeDuplicate[1], input);
        themeChanged();
        return json(response, 201, { theme });
      } catch (error) {
        return json(response, 400, {
          erro: error.message,
          codigo: error.code ?? "invalid",
        });
      }
    }
    const themeMatch = /^\/api\/themes\/([^/]+)$/.exec(pathname);
    if (themes && themeMatch && request.method === "PATCH") {
      try {
        const input = await readJson(request, THEME_BODY_LIMIT);
        const theme = await themes.updateTheme(themeMatch[1], input);
        themeChanged();
        return json(response, 200, { theme });
      } catch (error) {
        return json(response, 400, { erro: error.message, codigo: error.code ?? "invalid" });
      }
    }
    if (themes && themeMatch && request.method === "DELETE") {
      const removed = await themes.deleteTheme(themeMatch[1]);
      if (removed) themeChanged();
      return json(response, removed ? 200 : 404, { removed });
    }
    const themeUpload = /^\/api\/themes\/([^/]+)\/asset$/.exec(pathname);
    if (themes && themeUpload && request.method === "POST") {
      try {
        const saved = await themes.saveThemeAsset(themeUpload[1], {
          kind: url.searchParams.get("kind"),
          slot: url.searchParams.get("slot"),
          stream: request,
          mime: request.headers["content-type"],
          declaredSize: Number(request.headers["content-length"]) || undefined,
        });
        themeChanged();
        return json(response, 201, { asset: saved });
      } catch (error) {
        const status = error instanceof ThemeError && error.code === "too-large" ? 413 : 400;
        return json(response, status, { erro: error.message, codigo: error.code ?? "invalid" });
      }
    }
    if (themes && pathname === "/api/themes/packs" && request.method === "POST") {
      try {
        const input = await readJson(request);
        const pack = await themes.createPack(input);
        themeChanged();
        return json(response, 201, { pack });
      } catch (error) {
        return json(response, 400, { erro: error.message, codigo: error.code ?? "invalid" });
      }
    }
    const packMatch = /^\/api\/themes\/packs\/([^/]+)$/.exec(pathname);
    if (themes && packMatch && request.method === "PATCH") {
      try {
        const input = await readJson(request);
        const pack = await themes.updatePack(packMatch[1], input);
        themeChanged();
        return json(response, 200, { pack });
      } catch (error) {
        return json(response, 400, { erro: error.message, codigo: error.code ?? "invalid" });
      }
    }
    if (themes && packMatch && request.method === "DELETE") {
      const removed = await themes.deletePack(packMatch[1]);
      if (removed) themeChanged();
      return json(response, removed ? 200 : 404, { removed });
    }
    const packUpload = /^\/api\/themes\/packs\/([^/]+)\/asset$/.exec(pathname);
    if (themes && packUpload && request.method === "POST") {
      try {
        const saved = await themes.savePackAsset(packUpload[1], {
          slot: url.searchParams.get("slot"),
          stream: request,
          mime: request.headers["content-type"],
          declaredSize: Number(request.headers["content-length"]) || undefined,
        });
        themeChanged();
        return json(response, 201, { asset: saved });
      } catch (error) {
        const status = error instanceof ThemeError && error.code === "too-large" ? 413 : 400;
        return json(response, status, { erro: error.message, codigo: error.code ?? "invalid" });
      }
    }
    const adminAsset = /^\/themes\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (themes && adminAsset && request.method === "GET") {
      const opened = await themes.openAsset(adminAsset[1], adminAsset[2]);
      if (!opened) return json(response, 404, { erro: "Not found." });
      response.writeHead(200, {
        "Content-Type": opened.mime,
        "Content-Length": opened.size,
        "Cache-Control": "no-store",
      });
      opened.stream.pipe(response);
      return;
    }

    if (await handleBots(request, response, url)) return;
    if (request.method === "GET" && pathname === "/api/usuarios") {
      if (!accounts)
        return json(response, 409, {
          erro: "O painel de usuários só existe no modo servidor (com contas).",
          codigo: "sem-contas",
        });
      return json(response, 200, { usuarios: await accounts.adminList() });
    }
    const usuarioMatch = /^\/api\/usuarios\/([^/]+)$/.exec(pathname);
    if (request.method === "PATCH" && usuarioMatch) {
      if (!accounts)
        return json(response, 409, {
          erro: "O painel de usuários só existe no modo servidor (com contas).",
          codigo: "sem-contas",
        });
      let id;
      try {
        id = decodeURIComponent(usuarioMatch[1]);
      } catch {
        return json(response, 400, { erro: "Usuário inválido.", codigo: "invalido" });
      }
      let body;
      try {
        body = await readJson(request);
      } catch (cause) {
        if (!(cause instanceof BanError)) throw cause;
        return json(response, 400, { erro: cause.message, codigo: cause.codigo });
      }
      const changes = {};
      for (const campo of ["usuario", "exibicao", "senha"])
        if (body[campo] !== undefined) changes[campo] = body[campo];
      if (!Object.keys(changes).length)
        return json(response, 400, { erro: "Nada para alterar.", codigo: "invalido" });
      try {
        const usuario = await accounts.adminUpdate(id, changes);
        log.info("admin", `user updated: ${usuario.usuario}`, {
          conta: id,
          campos: Object.keys(changes),
        });
        return json(response, 200, { usuario });
      } catch (cause) {
        if (!(cause instanceof AccountError)) throw cause;
        return json(response, 400, { erro: cause.message, codigo: cause.code });
      }
    }
    if (request.method === "GET" && pathname === "/api/banidos") {
      return json(response, 200, { banidos: await bans.list() });
    }
    if (request.method === "POST" && pathname === "/api/banidos") {
      try {
        const body = await readJson(request);
        const tipo = body.tipo === "timeout" ? "timeout" : "ban";
        const minutos = Number(body.minutos);
        if (tipo === "timeout" && (!Number.isFinite(minutos) || minutos <= 0))
          return json(response, 400, { erro: "Informe os minutos do timeout.", codigo: "invalido" });
        const expiraEm = tipo === "timeout" ? Date.now() + Math.min(minutos, 525_600) * 60_000 : null;
        const porTag = body.alvoTipo === "tag" || body.tag !== undefined;
        const banido = await bans.set({
          ...(porTag ? { tag: body.tag } : { ip: body.ip }),
          motivo: body.motivo,
          tipo,
          expiraEm,
          criadoPor: user,
        });
        const alvo = banido.alvoTipo === "tag" ? banido.tag : banido.ip;
        log.warning(
          "admin",
          `${banido.alvoTipo === "tag" ? "Tag" : "IP"} ${banido.tipo === "timeout" ? "timeout" : "banned"}: ${alvo}`,
          { motivo: banido.motivo, expiraEm: banido.expiraEm },
        );
        return json(response, 201, { banido });
      } catch (cause) {
        if (!(cause instanceof BanError)) throw cause;
        return json(response, 400, { erro: cause.message, codigo: cause.codigo });
      }
    }
    const tagRoute = /^\/api\/banidos\/tag\/([^/]+)$/.exec(pathname);
    if (tagRoute && request.method === "DELETE") {
      let tag;
      try {
        tag = decodeURIComponent(tagRoute[1]);
      } catch {
        return json(response, 400, { erro: "Tag inválida.", codigo: "invalido" });
      }
      if (!(await bans.removeTag(tag)))
        return json(response, 404, { erro: "Tag não encontrada.", codigo: "nao-encontrado" });
      log.info("admin", `Tag liberada: ${tag}`);
      response.writeHead(204);
      return response.end();
    }
    const banRoute = /^\/api\/banidos\/([^/]+)$/.exec(pathname);
    if (banRoute && request.method === "DELETE") {
      let ip;
      try {
        ip = decodeURIComponent(banRoute[1]);
      } catch {
        return json(response, 400, { erro: "IP inválido.", codigo: "invalido" });
      }
      if (!(await bans.remove(ip)))
        return json(response, 404, { erro: "IP não encontrado.", codigo: "nao-encontrado" });
      log.info("admin", `IP liberado: ${ip}`);
      response.writeHead(204);
      return response.end();
    }
    return json(response, 404, { erro: "Não encontrado.", codigo: "nao-encontrado" });
  }

  return {
    /**
 * Open the door. Default: only the machine itself (host 127.0.0.1).
 */
    open({ porta: port, host = "127.0.0.1" }) {
      server = http.createServer((request, response) => {
        handle(request, response).catch((error) => {
          log.error("admin", `panel error: ${error.message}`);
          if (!response.headersSent) json(response, 500, { erro: "Erro interno.", codigo: "interno" });
          else response.end();
        });
      });
      server.on("connection", (c) => {
        connections.add(c);
        c.on("close", () => connections.delete(c));
      });
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          const address = server.address();
          log.info("admin", `admin panel at http://${host}:${address.port}`);
          resolve({ porta: address.port });
        });
      });
    },
    close() {
      return new Promise((done) => {
        if (!server) return done();
        for (const c of connections) c.destroy();
        server.close(() => done());
      });
    },
  };
}
