import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createOfficialApps,
  localOfficialCatalog,
  normalizeOfficialCatalog,
} from "./official.js";

describe("official app catalog", () => {
  it("normalizes entries and resolves relative URLs against the provider", () => {
    const catalog = normalizeOfficialCatalog(
      {
        version: 1,
        revision: 4,
        server: [
          {
            id: "official-app",
            name: "Oficial",
            version: "1.0.0",
            entry: "/community-apps/official-app/token/index.html",
            icon: "✨",
            scope: "server",
          },
        ],
        community: [
          {
            id: "community-app",
            name: "Comunidade",
            version: "2.0.0",
            entry: "community-apps/community-app/token/index.html",
            scope: "community",
          },
        ],
      },
      "https://official.test",
    );
    assert.equal(catalog.revision, 4);
    assert.equal(
      catalog.server[0].entry,
      "https://official.test/community-apps/official-app/token/index.html",
    );
    assert.equal(
      catalog.community[0].entry,
      "https://official.test/community-apps/community-app/token/index.html",
    );
    assert.equal(catalog.server[0].scope, "server");
    assert.equal(catalog.community[0].scope, "community");
  });

  it("builds the local official catalog split by scope with absolute entries", () => {
    const store = {
      revision: 7,
      publicCatalog: () => ({
        revision: 7,
        apps: [
          {
            id: "server-app",
            name: "Server",
            scope: "server",
            entry: "/community-apps/server-app/token/index.html",
          },
          {
            id: "community-app",
            name: "Community",
            scope: "community",
            entry: "/community-apps/community-app/token/index.html",
          },
        ],
      }),
    };
    const catalog = localOfficialCatalog(store, "https://official.test");
    assert.equal(catalog.revision, 7);
    assert.equal(catalog.server.length, 1);
    assert.equal(catalog.community.length, 1);
    assert.equal(
      catalog.server[0].entry,
      "https://official.test/community-apps/server-app/token/index.html",
    );
  });

  it("fetches the provider catalog, caches it and finds apps for room sessions", async () => {
    let calls = 0;
    let clock = 1000;
    const official = createOfficialApps({
      env: { VERTICE_OFFICIAL_PROVIDER_URL: "https://provider.test" },
      now: () => clock,
      ttlMs: 5000,
      fetchImpl: async (url) => {
        calls += 1;
        assert.equal(url, "https://provider.test/api/apps/official");
        return {
          ok: true,
          json: async () => ({
            version: 1,
            revision: 3,
            server: [
              {
                id: "official-app",
                name: "Oficial",
                version: "1.0.0",
                entry: "/community-apps/official-app/token/index.html",
              },
            ],
            community: [
              {
                id: "community-app",
                name: "Comunidade",
                version: "1.0.0",
                entry: "/community-apps/community-app/token/index.html",
              },
            ],
          }),
        };
      },
    });
    const first = await official.getCatalog();
    const second = await official.getCatalog();
    assert.equal(calls, 1);
    assert.equal(first.revision, 3);
    assert.equal(second.server[0].id, "official-app");
    assert.equal(official.findApp("official-app")?.entry.includes("https://provider.test"), true);
    assert.equal(official.findApp("community-app")?.scope, "community");
    assert.equal(official.findApp("missing"), null);

    clock += 6000;
    await official.getCatalog();
    assert.equal(calls, 2);

    // ensureApp forces a refresh when an app id is not cached yet.
    const refreshed = createOfficialApps({
      env: { VERTICE_OFFICIAL_APPS_URL: "https://apps.test" },
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          server: [{ id: "late-app", name: "Late", version: "1.0.0", entry: "/x" }],
          community: [],
        }),
      }),
    });
    const found = await refreshed.ensureApp("late-app");
    assert.equal(found.id, "late-app");
  });

  it("reports unavailable provider errors without throwing when no cache exists", async () => {
    const official = createOfficialApps({
      env: { VERTICE_OFFICIAL_PROVIDER_URL: "https://provider.test" },
      fetchImpl: async () => ({ ok: false, status: 503 }),
    });
    await assert.rejects(official.getCatalog(), /HTTP 503/);
    assert.equal(await official.ensureApp("anything"), null);
    assert.ok(official.lastError);
  });
});
