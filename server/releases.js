// Release notes proxy. The browser used to call the GitHub API directly and
// hit its 60 requests/hour unauthenticated limit per IP (shared NATs exhaust it,
// and release asset downloads are not always CORS-friendly). The server now
// fetches the public release list once per TTL, embeds each `info-release.yml`
// and serves the result on `/api/releases`. An optional token raises the limit
// for busy instances without ever exposing it to clients.

const DEFAULT_RELEASES_URL =
  "https://api.github.com/repos/team-vertice/vertice-releases/releases?per_page=20";
const INFO_RELEASE = /^info-release\.ya?ml$/i;
const MAX_INFO_BYTES = 64 * 1024;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Cache-Control, Pragma",
};

const replyJson = (response, status, body, headers = {}) => {
  response.writeHead(status, {
    ...CORS,
    "Content-Type": "application/json; charset=utf-8",
    ...headers,
  });
  return response.end(JSON.stringify(body));
};

export function createReleaseFeed({
  url = process.env.VERTICE_RELEASES_API || DEFAULT_RELEASES_URL,
  token = process.env.VERTICE_GITHUB_TOKEN || process.env.GITHUB_TOKEN || "",
  fetchImpl = globalThis.fetch,
  ttlMs = Math.max(
    60_000,
    Number(process.env.VERTICE_RELEASES_TTL_MS) || 60 * 60 * 1000,
  ),
  retryMs = 60_000,
  timeoutMs = 8_000,
  maxInfo = 15,
  now = () => Date.now(),
} = {}) {
  let cache = null;
  let pending = null;
  let failureUntil = 0;

  async function fetchInfo(assetUrl) {
    if (!assetUrl) return null;
    try {
      const response = await fetchImpl(assetUrl, {
        headers: { "User-Agent": "vertice-server" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response?.ok) return null;
      const text = await response.text();
      return text.length <= MAX_INFO_BYTES ? text : null;
    } catch {
      return null;
    }
  }

  async function refresh() {
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "vertice-server",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (cache?.etag) headers["If-None-Match"] = cache.etag;
    const response = await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response?.status === 304 && cache) {
      cache.expiresAt = now() + ttlMs;
      return cache.data;
    }
    if (!response?.ok) {
      throw new Error(`GitHub releases request failed (${response?.status})`);
    }
    const raw = await response.json();
    if (!Array.isArray(raw)) throw new Error("Invalid release list");
    const selected = raw
      .filter(
        (item) =>
          item &&
          typeof item === "object" &&
          !item.draft &&
          !item.prerelease,
      )
      .slice(0, maxInfo);
    const releases = await Promise.all(
      selected.map(async (item) => {
        const asset = (item.assets ?? []).find((entry) =>
          INFO_RELEASE.test(String(entry?.name ?? "")),
        );
        const infoRelease = await fetchInfo(
          String(asset?.browser_download_url ?? ""),
        );
        return {
          tag_name: String(item.tag_name ?? ""),
          name: String(item.name ?? ""),
          published_at: String(item.published_at ?? ""),
          html_url: String(item.html_url ?? ""),
          info_release: infoRelease,
        };
      }),
    );
    const etag = response.headers?.get?.("etag") || null;
    const data = { releases };
    cache = { data, etag, expiresAt: now() + ttlMs };
    return data;
  }

  async function get() {
    const current = now();
    if (cache && current < cache.expiresAt) return cache.data;
    if (pending) return pending;
    if (!cache && current < failureUntil)
      throw new Error("Release feed unavailable");
    pending = (async () => {
      try {
        return await refresh();
      } catch (error) {
        if (cache) {
          // Keep serving the previous list while GitHub is rate limited or down.
          cache.expiresAt = now() + retryMs;
          return cache.data;
        }
        failureUntil = now() + retryMs;
        throw error;
      } finally {
        pending = null;
      }
    })();
    return pending;
  }

  return { get };
}

export function createReleaseRoutes(feed) {
  return async function handle(request, response, requestUrl) {
    if (requestUrl.pathname !== "/api/releases") return false;
    if (request.method === "OPTIONS") {
      response.writeHead(204, CORS).end();
      return true;
    }
    if (request.method !== "GET") {
      replyJson(response, 404, { erro: "Não encontrado." });
      return true;
    }
    try {
      const data = await feed.get();
      replyJson(response, 200, data, {
        "Cache-Control": "public, max-age=300",
      });
    } catch {
      replyJson(
        response,
        503,
        { erro: "Novidades indisponíveis." },
        { "Cache-Control": "no-store" },
      );
    }
    return true;
  };
}
