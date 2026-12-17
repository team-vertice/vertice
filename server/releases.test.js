import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createReleaseFeed, createReleaseRoutes } from "./releases.js";

const rawRelease = {
  tag_name: "v2.15.4",
  name: "Vértice v2.15.4",
  published_at: "2026-12-17T16:06:29Z",
  html_url: "https://example.test/v2.15.4",
  assets: [
    {
      name: "info-release.yml",
      browser_download_url: "https://example.test/info-2.15.4.yml",
    },
  ],
};

const infoText = "version: 2.15.4\npt:\n  - Novidade do servidor\n";

function startApi({ fail = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    const target = String(url);
    if (target.startsWith("https://api.github.com/")) {
      if (fail)
        return {
          ok: false,
          status: 403,
          headers: new Headers(),
        };
      return {
        ok: true,
        status: 200,
        headers: new Headers({ etag: '"list-1"' }),
        json: async () => [rawRelease],
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () => infoText,
    };
  };
  return { calls, fetchImpl };
}

function fakeResponse() {
  const response = {
    status: 0,
    headers: {},
    body: "",
    writeHead(status, headers) {
      response.status = status;
      response.headers = headers ?? {};
      return response;
    },
    end(body) {
      response.body = String(body ?? "");
      return response;
    },
  };
  return response;
}

describe("release feed proxy", () => {
  it("fetches once, embeds info-release.yml and caches the result", async () => {
    const { calls, fetchImpl } = startApi();
    let time = 1_000;
    const feed = createReleaseFeed({
      url: "https://api.github.com/repos/team-vertice/vertice-releases/releases?per_page=20",
      token: "secret-token",
      fetchImpl,
      ttlMs: 60_000,
      now: () => time,
    });

    const first = await feed.get();
    assert.equal(first.releases.length, 1);
    assert.equal(first.releases[0].tag_name, "v2.15.4");
    assert.equal(first.releases[0].info_release, infoText);
    assert.equal(
      calls[0].options.headers.Authorization,
      "Bearer secret-token",
    );
    assert.equal(calls.length, 2);

    await feed.get();
    assert.equal(calls.length, 2);

    time += 60_001;
    const second = await feed.get();
    assert.equal(calls.length, 4);
    assert.equal(second.releases[0].info_release, infoText);
  });

  it("keeps serving stale data when GitHub fails", async () => {
    const { calls, fetchImpl } = startApi();
    let time = 1_000;
    let fail = false;
    let requests = 0;
    const feed = createReleaseFeed({
      fetchImpl: async (url, options) => {
        requests += 1;
        if (String(url).startsWith("https://api.github.com/") && fail)
          return { ok: false, status: 403, headers: new Headers() };
        return fetchImpl(url, options);
      },
      ttlMs: 60_000,
      now: () => time,
    });

    const first = await feed.get();
    assert.equal(first.releases[0].tag_name, "v2.15.4");
    fail = true;
    time += 60_001;
    const stale = await feed.get();
    assert.equal(stale.releases[0].tag_name, "v2.15.4");
    assert.ok(calls.length >= 2);
    assert.ok(requests >= 3);
  });

  it("serves /api/releases and returns 503 when there is no cache", async () => {
    const { fetchImpl } = startApi();
    const feed = createReleaseFeed({ fetchImpl });
    await feed.get();
    const routes = createReleaseRoutes(feed);

    const ok = fakeResponse();
    await routes(
      { method: "GET" },
      ok,
      new URL("https://example.test/api/releases"),
    );
    assert.equal(ok.status, 200);
    assert.equal(ok.headers["Cache-Control"], "public, max-age=300");
    assert.equal(JSON.parse(ok.body).releases[0].tag_name, "v2.15.4");

    const brokenFeed = createReleaseFeed({
      fetchImpl: async () => ({ ok: false, status: 403, headers: new Headers() }),
    });
    const brokenRoutes = createReleaseRoutes(brokenFeed);
    const unavailable = fakeResponse();
    await brokenRoutes(
      { method: "GET" },
      unavailable,
      new URL("https://example.test/api/releases"),
    );
    assert.equal(unavailable.status, 503);
    assert.equal(JSON.parse(unavailable.body).erro, "Novidades indisponíveis.");
  });
});
