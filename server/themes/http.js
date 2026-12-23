// HTTP surface for server event themes and private account themes.
import { parseByteRange } from "../byte-range.js";
import { officialThemesBaseUrl } from "../config/official-provider.js";
import { ThemeError } from "./store.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const json = (response, status, body, extra = {}) => {
  response.writeHead(status, {
    ...CORS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extra,
  });
  return response.end(JSON.stringify(body));
};

// Account themes carry their CSS inside the JSON; leave generous headroom
// above the previous 24k CSS cap without allowing an unbounded request body.
const MAX_THEME_BODY_BYTES = 4 * 1024 * 1024;

async function readJson(request, limit = MAX_THEME_BODY_BYTES) {
  const parts = [];
  let total = 0;
  for await (const part of request) {
    total += part.length;
    if (total > limit) throw new ThemeError("invalid", "Request body is too large.");
    parts.push(part);
  }
  if (!parts.length) return {};
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new ThemeError("invalid", "Invalid JSON.");
  }
}

function statusFor(error) {
  switch (error?.code) {
    case "too-large":
      return 413;
    case "quota":
    case "limit":
      return 409;
    case "not-found":
      return 404;
    case "invalid":
      return 400;
    default:
      return 500;
  }
}

function rangeOf(request, size) {
  if (!request.headers.range) return null;
  return parseByteRange(request.headers.range, size);
}

function requestOrigin(request) {
  const proto =
    String(request?.headers?.["x-forwarded-proto"] ?? "")
      .split(",")[0]
      .trim() || (request?.socket?.encrypted ? "https" : "http");
  const host =
    request?.headers?.["x-forwarded-host"] || request?.headers?.host;
  return host ? `${proto}://${host}` : "";
}

function absoluteAssetUrl(url, base) {
  if (!url || /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) || /^(?:data|blob):/i.test(url))
    return url;
  return `${base}${url.startsWith("/") ? "" : "/"}${url}`;
}

function absoluteSource(source, base) {
  if (source?.kind !== "url" || !source.url) return source;
  return { ...source, url: absoluteAssetUrl(source.url, base) };
}

/** Relative `/themes/...` paths must resolve on the official provider, not on the client's server. */
function absoluteCatalog(catalog, base) {
  if (!base || !catalog) return catalog;
  return {
    ...catalog,
    themes: (catalog.themes ?? []).map((theme) => ({
      ...theme,
      background:
        theme.background?.kind === "media" && theme.background.url
          ? {
              ...theme.background,
              url: absoluteAssetUrl(theme.background.url, base),
            }
          : theme.background,
      soundOverrides: theme.soundOverrides
        ? Object.fromEntries(
            Object.entries(theme.soundOverrides).map(([slot, source]) => [
              slot,
              absoluteSource(source, base),
            ]),
          )
        : theme.soundOverrides,
      advanced: theme.advanced?.assets
        ? {
            ...theme.advanced,
            assets: theme.advanced.assets.map((asset) => ({
              ...asset,
              url: asset.url ? absoluteAssetUrl(asset.url, base) : asset.url,
            })),
          }
        : theme.advanced,
    })),
    packs: (catalog.packs ?? []).map((pack) => ({
      ...pack,
      slots: pack.slots
        ? Object.fromEntries(
            Object.entries(pack.slots).map(([slot, source]) => [
              slot,
              absoluteSource(source, base),
            ]),
          )
        : pack.slots,
    })),
  };
}

async function serveAsset(response, opener, request, { privateCache = false } = {}) {
  const full = await opener();
  if (!full) return response.writeHead(404, CORS).end();
  const range = rangeOf(request, full.size);
  let opened = full;
  if (range) {
    full.stream?.destroy?.();
    opened = await opener(range);
  }
  const start = range?.start ?? 0;
  const end = range?.end ?? opened.size - 1;
  response.writeHead(range ? 206 : 200, {
    ...CORS,
    "Content-Type": opened.mime || "application/octet-stream",
    "Content-Length": end - start + 1,
    "Accept-Ranges": "bytes",
    ...(range
      ? { "Content-Range": `bytes ${start}-${end}/${opened.size}` }
      : {}),
    "Cache-Control": privateCache
      ? "private, max-age=3600"
      : "public, max-age=31536000, immutable",
    ...(privateCache ? { Vary: "Authorization" } : {}),
    "X-Content-Type-Options": "nosniff",
  });
  opened.stream.pipe(response);
}

export function createThemeRoutes({
  themes = null,
  accountThemes = null,
  official = null,
  officialServer = false,
  accounts = null,
  log = null,
} = {}) {
  const isOfficialRequest = (request) =>
    typeof officialServer === "function"
      ? Boolean(officialServer(request))
      : Boolean(officialServer);

  async function accountId(request) {
    if (!accounts || !accountThemes) return null;
    const token = String(request.headers.authorization ?? "").split(" ")[1];
    if (!token) return null;
    const socket = await accounts.socketByAccess(token);
    return socket?.conta?.id ?? null;
  }

  /**
   * Catalog shown in the server tab. On the provider's own server this is the
   * same catalog external clients receive as official: a published server
   * catalog wins; the build baseline is the fallback while nothing was
   * published yet.
   */
  async function serverCatalog(request) {
    const published = themes
      ? await themes.publicList()
      : { version: 1, revision: 0, themes: [], packs: [], forced: null };
    if (!isOfficialRequest(request) || !official) return published;
    if (published.themes.length || published.packs.length) return published;
    return { ...official.catalog(), forced: published.forced ?? null };
  }

  return async function handle(request, response, url) {
    const path = url.pathname;

    if (request.method === "OPTIONS" && path.startsWith("/api/themes")) {
      response.writeHead(204, CORS).end();
      return true;
    }
    if (path === "/api/themes" && request.method === "GET") {
      return json(response, 200, await serverCatalog(request));
    }

    if (path === "/api/themes/official" && request.method === "GET") {
      // On the provider's own server there is only one catalog: the server
      // catalog. Clients on other servers fetch this same list as the official
      // catalog, so nobody has to keep two separate selections in sync.
      if (isOfficialRequest(request)) {
        const base = officialThemesBaseUrl(
          process.env,
          requestOrigin(request),
        );
        return json(
          response,
          200,
          absoluteCatalog(await serverCatalog(request), base),
        );
      }
      return json(
        response,
        200,
        official
          ? official.catalog()
          : { version: 1, revision: 0, themes: [], packs: [] },
      );
    }

    if (
      /^\/api\/(?:themes|sound-packs)\/official\/[^/]+\/asset\/[^/]+$/.test(
        path,
      )
    ) {
      return response.writeHead(404, CORS).end();
    }

    const publicAsset = /^\/themes\/([^/]+)\/([^/]+)$/.exec(path);
    if (publicAsset && request.method === "GET") {
      if (!themes) return response.writeHead(404, CORS).end();
      await serveAsset(
        response,
        (range) => themes.openAsset(publicAsset[1], publicAsset[2], range),
        request,
      );
      return true;
    }

    if (path === "/api/themes/account" && request.method === "GET") {
      const account = await accountId(request);
      if (!account) return json(response, 401, { error: "Sign in first." });
      return json(response, 200, { themes: await accountThemes.list(account) });
    }

    if (path === "/api/themes/account" && request.method === "POST") {
      const account = await accountId(request);
      if (!account) return json(response, 401, { error: "Sign in first." });
      try {
        const body = await readJson(request);
        const theme = await accountThemes.create(account, body);
        return json(response, 201, { theme });
      } catch (error) {
        if (error instanceof ThemeError)
          return json(response, statusFor(error), { error: error.message, code: error.code });
        log?.error?.("temas", `account theme create failed: ${error.message}`);
        return json(response, 500, { error: "Could not save the theme." });
      }
    }

    const accountTheme = /^\/api\/themes\/account\/([^/]+)$/.exec(path);
    if (accountTheme && (request.method === "PATCH" || request.method === "DELETE")) {
      const account = await accountId(request);
      if (!account) return json(response, 401, { error: "Sign in first." });
      try {
        if (request.method === "DELETE") {
          const removed = await accountThemes.remove(account, accountTheme[1]);
          return json(response, removed ? 200 : 404, { removed });
        }
        const body = await readJson(request);
        const theme = await accountThemes.update(account, accountTheme[1], body);
        return json(response, 200, { theme });
      } catch (error) {
        if (error instanceof ThemeError)
          return json(response, statusFor(error), { error: error.message, code: error.code });
        log?.error?.("temas", `account theme update failed: ${error.message}`);
        return json(response, 500, { error: "Could not save the theme." });
      }
    }

    const accountAsset = /^\/api\/themes\/account\/([^/]+)\/asset\/([^/]+)$/.exec(path);
    if (accountAsset && request.method === "GET") {
      const account = await accountId(request);
      if (!account) return json(response, 401, { error: "Sign in first." });
      await serveAsset(
        response,
        (range) =>
          accountThemes.openAsset(account, accountAsset[1], accountAsset[2], range),
        request,
        { privateCache: true },
      );
      return true;
    }

    if (accountTheme && request.method === "POST") {
      // Not used: assets have their own path below.
      return json(response, 405, { error: "Use /asset." });
    }

    const accountUpload = /^\/api\/themes\/account\/([^/]+)\/asset$/.exec(path);
    if (accountUpload && request.method === "POST") {
      const account = await accountId(request);
      if (!account) return json(response, 401, { error: "Sign in first." });
      try {
        const saved = await accountThemes.saveAsset(account, accountUpload[1], {
          kind: url.searchParams.get("kind"),
          slot: url.searchParams.get("slot"),
          stream: request,
          mime: request.headers["content-type"],
          declaredSize: Number(request.headers["content-length"]) || undefined,
        });
        return json(response, 201, { asset: saved });
      } catch (error) {
        if (error instanceof ThemeError)
          return json(response, statusFor(error), { error: error.message, code: error.code });
        log?.error?.("temas", `account asset upload failed: ${error.message}`);
        return json(response, 500, { error: "Could not save the file." });
      }
    }

    return false;
  };
}
