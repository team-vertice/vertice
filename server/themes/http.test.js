import assert from "node:assert/strict";
import { test } from "node:test";
import { createThemeRoutes } from "./http.js";
import { createOfficialThemes } from "./official.js";

function fakeResponse() {
  return {
    status: 0,
    headers: {},
    body: "",
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers ?? {};
      return this;
    },
    end(chunk = "") {
      this.body += String(chunk);
      return this;
    },
  };
}

async function get(routes, path) {
  const response = fakeResponse();
  const url = new URL(`http://localhost${path}`);
  const handled = await routes(
    { method: "GET", headers: {}, url },
    response,
    url,
  );
  return {
    handled,
    status: response.status,
    body: response.body ? JSON.parse(response.body) : null,
  };
}

function emptyStore() {
  return {
    publicList: async () => ({
      version: 1,
      revision: 0,
      themes: [],
      packs: [],
      forced: null,
    }),
  };
}

test("official server falls back to the build catalog in the server tab", async () => {
  const official = createOfficialThemes();
  const routes = createThemeRoutes({
    themes: emptyStore(),
    official,
    officialServer: true,
  });

  const server = await get(routes, "/api/themes");
  assert.equal(server.status, 200);
  assert.deepEqual(server.body.themes, official.catalog().themes);
  assert.deepEqual(server.body.packs, official.catalog().packs);

  const officialRoute = await get(routes, "/api/themes/official");
  assert.equal(officialRoute.status, 200);
  assert.deepEqual(officialRoute.body.themes, server.body.themes);
});

test("published server themes win over the build catalog", async () => {
  const published = {
    version: 1,
    revision: 4,
    themes: [{ id: "published-theme", name: "Published", origin: "server" }],
    packs: [],
    forced: null,
  };
  const routes = createThemeRoutes({
    themes: { publicList: async () => published },
    official: createOfficialThemes(),
    officialServer: true,
  });

  const server = await get(routes, "/api/themes");
  assert.equal(server.status, 200);
  assert.deepEqual(server.body, published);

  const officialRoute = await get(routes, "/api/themes/official");
  assert.equal(officialRoute.status, 200);
  assert.deepEqual(officialRoute.body, published);
});

test("official server returns absolute asset URLs for other origins", async () => {
  const published = {
    version: 1,
    revision: 2,
    themes: [
      {
        id: "published-theme",
        name: "Published",
        origin: "server-event",
        revision: 1,
        background: {
          kind: "media",
          url: "/themes/published-theme/bg",
          mime: "image/gif",
        },
        overlay: 0,
        blur: 0,
        fit: "cover",
        position: "center",
        soundOverrides: {
          join: { kind: "url", url: "/themes/published-theme/join" },
        },
        forced: true,
      },
    ],
    packs: [
      {
        id: "published-pack",
        name: "Pack",
        origin: "server",
        slots: { join: { kind: "url", url: "/themes/published-pack/join" } },
      },
    ],
    forced: "published-theme",
  };
  const routes = createThemeRoutes({
    themes: { publicList: async () => published },
    official: createOfficialThemes(),
    officialServer: true,
  });
  const response = fakeResponse();
  const url = new URL("http://localhost/api/themes/official");
  await routes(
    {
      method: "GET",
      headers: { host: "oficial.test", "x-forwarded-proto": "https" },
      url,
    },
    response,
    url,
  );
  assert.equal(response.status, 200);
  const body = JSON.parse(response.body);
  assert.equal(
    body.themes[0].background.url,
    "https://oficial.test/themes/published-theme/bg",
  );
  assert.equal(
    body.themes[0].soundOverrides.join.url,
    "https://oficial.test/themes/published-theme/join",
  );
  assert.equal(
    body.packs[0].slots.join.url,
    "https://oficial.test/themes/published-pack/join",
  );
});

test("external servers receive the build catalog as official", async () => {
  const routes = createThemeRoutes({
    themes: emptyStore(),
    official: createOfficialThemes(),
    officialServer: false,
  });

  const server = await get(routes, "/api/themes");
  assert.deepEqual(server.body.themes, []);

  const officialRoute = await get(routes, "/api/themes/official");
  assert.equal(officialRoute.status, 200);
  assert.ok(officialRoute.body.themes.length >= 1);
  assert.equal(officialRoute.body.themes[0].origin, "official");
});
