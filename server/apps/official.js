// Official app catalog. The official server exposes its approved "server" apps
// and "community" apps under /api/apps/official; other deployments and the
// local desktop proxy that catalog using the official-provider envs.
import { APP_LIMITS, isValidAppId } from "../../shared/apps.js";
import { officialAppsBaseUrl } from "../config/official-provider.js";

const DEFAULT_ICON = "🧩";
const DEFAULT_COLOR = "#c7f277";

function absoluteUrl(value, base) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(raw) || /^(?:data|blob):/i.test(raw))
    return raw;
  try {
    return new URL(raw, `${String(base ?? "").replace(/\/+$/, "")}/`).href;
  } catch {
    return raw;
  }
}

function normalizeItem(raw, base, fallbackScope = "community") {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id ?? "").trim();
  if (!isValidAppId(id)) return null;
  const entry = absoluteUrl(raw.entry, base);
  if (!entry) return null;
  const scope =
    raw.scope === "server"
      ? "server"
      : raw.scope === "community"
        ? "community"
        : fallbackScope;
  const minPlayers = Number.isInteger(Number(raw.minPlayers))
    ? Math.min(APP_LIMITS.maxParticipants, Math.max(1, Number(raw.minPlayers)))
    : 1;
  const maxPlayers = Number.isInteger(Number(raw.maxPlayers))
    ? Math.min(
        APP_LIMITS.maxParticipants,
        Math.max(minPlayers, Number(raw.maxPlayers)),
      )
    : APP_LIMITS.maxParticipants;
  return {
    id,
    name: String(raw.name ?? id).slice(0, 80),
    description: String(raw.description ?? "").slice(0, 300),
    version: String(raw.version ?? "1.0.0").slice(0, 32),
    entry,
    icon: String(raw.icon || DEFAULT_ICON).slice(0, 16),
    color: /^#[0-9a-fA-F]{6}$/.test(String(raw.color ?? ""))
      ? String(raw.color)
      : DEFAULT_COLOR,
    minPlayers,
    maxPlayers,
    permissions: Array.isArray(raw.permissions)
      ? raw.permissions.map(String).slice(0, 12)
      : [],
    source: scope === "server" ? "server" : "community",
    scope,
    author: String(raw.author ?? "").slice(0, 80),
    ...(raw.submittedAt != null ? { submittedAt: Number(raw.submittedAt) || null } : {}),
    ...(raw.approvedAt != null ? { approvedAt: Number(raw.approvedAt) || null } : {}),
    ...(raw.updatedAt != null ? { updatedAt: Number(raw.updatedAt) || null } : {}),
    ...(raw.rating && typeof raw.rating === "object"
      ? {
          rating: {
            average: Number(raw.rating.average) || 0,
            count: Number(raw.rating.count) || 0,
          },
        }
      : {}),
  };
}

export function normalizeOfficialCatalog(raw, base) {
  const empty = { version: 1, revision: 0, server: [], community: [] };
  if (!raw || typeof raw !== "object") return empty;
  return {
    version: Number(raw.version) || 1,
    revision: Number(raw.revision) || 0,
    server: (Array.isArray(raw.server) ? raw.server : [])
      .map((item) => normalizeItem(item, base, "server"))
      .filter(Boolean),
    community: (Array.isArray(raw.community) ? raw.community : [])
      .map((item) => normalizeItem(item, base, "community"))
      .filter(Boolean),
  };
}

/** Catalog published by the official server itself (relative entries made absolute). */
export function localOfficialCatalog(store, origin) {
  const apps = store ? store.publicCatalog().apps : [];
  const absolute = apps.map((app) => ({
    ...app,
    entry: absoluteUrl(app.entry, origin),
  }));
  return {
    version: 1,
    revision: store?.revision ?? 0,
    server: absolute.filter((app) => app.scope === "server"),
    community: absolute.filter((app) => app.scope === "community"),
  };
}

export function createOfficialApps({
  env = process.env,
  fetchImpl = globalThis.fetch,
  ttlMs = 60_000,
  now = Date.now,
  log = null,
} = {}) {
  let cache = {
    catalog: { version: 1, revision: 0, server: [], community: [] },
    at: 0,
    loaded: false,
  };
  let lastError = null;
  let inflight = null;

  const baseUrl = () => officialAppsBaseUrl(env);

  function findIn(catalog, id) {
    const clean = String(id ?? "").trim();
    if (!clean) return null;
    return (
      catalog.server.find((app) => app.id === clean) ??
      catalog.community.find((app) => app.id === clean) ??
      null
    );
  }

  async function load({ force = false } = {}) {
    if (!force && cache.loaded && now() - cache.at < ttlMs) return cache.catalog;
    if (inflight) return inflight;
    inflight = (async () => {
      const base = baseUrl();
      if (typeof fetchImpl !== "function")
        throw new Error("fetch indisponível para carregar o catálogo oficial.");
      const response = await fetchImpl(`${base}/api/apps/official`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const raw = await response.json();
      const catalog = normalizeOfficialCatalog(raw, base);
      cache = { catalog, at: now(), loaded: true };
      lastError = null;
      return catalog;
    })()
      .catch((error) => {
        lastError = error;
        log?.warning?.("apps", `official app catalog unavailable: ${error.message}`);
        if (cache.loaded) return cache.catalog;
        throw error;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  }

  return {
    getCatalog: load,
    findApp(id) {
      return findIn(cache.catalog, id);
    },
    async ensureApp(id) {
      const found = findIn(cache.catalog, id);
      if (found) return found;
      try {
        await load({ force: true });
      } catch {
        return null;
      }
      return findIn(cache.catalog, id);
    },
    get lastError() {
      return lastError;
    },
  };
}
