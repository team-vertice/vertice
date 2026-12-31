import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { APP_PACKAGE_LIMITS } from "../../shared/apps.js";
import { createZip } from "../../shared/zip.js";
import { createAppRoutes } from "./http.js";
import { createAppStore } from "./store.js";

function zipFor(id = "trivia", version = "1.0.0", extra = {}) {
  return Buffer.from(
    createZip([
      {
        name: "vertice-app.json",
        data: Buffer.from(
          JSON.stringify({
            format: "vertice-app",
            id,
            name: "Trivia",
            description: "Perguntas",
            version,
            entry: "index.html",
            icon: "🎯",
            maxPlayers: 5,
            ...extra,
          }),
        ),
      },
      {
        name: "index.html",
        data: Buffer.from(
          '<!doctype html><link rel="stylesheet" href="style.css"><h1>Trivia</h1>',
        ),
      },
      { name: "style.css", data: Buffer.from("body { color: red; }") },
    ]),
  );
}

describe("app HTTP routes", () => {
  let folder;
  let store;
  let server;
  let base;

  before(async () => {
    folder = mkdtempSync(join(tmpdir(), "vertice-app-http-"));
    store = createAppStore({ folder });
    const route = createAppRoutes({
      store,
      accounts: { profileByAccess: async () => null },
      officialApps: {
        getCatalog: async () => ({
          version: 1,
          revision: 9,
          server: [
            {
              id: "official-server-app",
              name: "Oficial do Servidor",
              version: "1.0.0",
              entry: "https://official.test/community-apps/official/app/index.html",
              minPlayers: 1,
              maxPlayers: 8,
              scope: "server",
            },
          ],
          community: [
            {
              id: "official-community-app",
              name: "Oficial da Comunidade",
              version: "2.0.0",
              entry: "https://official.test/community-apps/community/app/index.html",
              minPlayers: 1,
              maxPlayers: 8,
              scope: "community",
            },
          ],
        }),
      },
    });
    server = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      route(request, response, url)
        .then((handled) => {
          if (!handled) response.writeHead(404).end();
        })
        .catch((error) => response.writeHead(500).end(String(error)));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(folder, { recursive: true, force: true });
  });

  it("reads the public catalog, proxies the official catalog and disables deploy mutations", async () => {
    const catalog = await fetch(`${base}/api/apps`);
    assert.equal(catalog.status, 200);
    const body = await catalog.json();
    assert.ok(body.apps.some((app) => app.id === "quiz" && app.source === "builtin"));
    assert.ok(body.apps.every((app) => app.scope === undefined || app.scope === "server" || app.scope === "community"));

    const official = await fetch(`${base}/api/apps/official`);
    assert.equal(official.status, 200);
    assert.equal(official.headers.get("access-control-allow-origin"), "*");
    const officialBody = await official.json();
    assert.equal(officialBody.server.length, 1);
    assert.equal(officialBody.server[0].id, "official-server-app");
    assert.equal(officialBody.community[0].id, "official-community-app");

    // Deploy mode mutations moved to the developer panel.
    for (const [path, method] of [
      ["/api/apps", "POST"],
      ["/api/apps/submissions", "GET"],
      ["/api/apps/trivia/approve", "POST"],
      ["/api/apps/trivia", "PATCH"],
      ["/api/apps/trivia", "DELETE"],
    ]) {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { "content-type": "application/zip" },
        body: method === "POST" ? zipFor() : undefined,
      });
      assert.equal(response.status, 404, `${method} ${path}`);
    }
  });

  it("builds the official server catalog locally with absolute entry URLs", async () => {
    const localFolder = mkdtempSync(join(tmpdir(), "vertice-app-http-official-"));
    const localStore = createAppStore({ folder: localFolder });
    await localStore.submit(
      await import("./package.js").then(({ parseAppPackage }) =>
        parseAppPackage(zipFor("server-app", "1.0.0", { name: "Server App" })),
      ),
      { id: "admin-1", username: "admin", name: "Admin" },
      { autoApprove: true, scope: "server" },
    );
    await localStore.submit(
      await import("./package.js").then(({ parseAppPackage }) =>
        parseAppPackage(zipFor("community-app", "1.0.0", { name: "Community App" })),
      ),
      { id: "dev-1", username: "dev", name: "Dev" },
      { autoApprove: true, scope: "community" },
    );
    const route = createAppRoutes({
      store: localStore,
      accounts: { profileByAccess: async () => null },
      isOfficialRequest: () => true,
      publicUrl: () => "https://official.test",
    });
    const localServer = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      route(request, response, url).then((handled) => {
        if (!handled) response.writeHead(404).end();
      });
    });
    await new Promise((resolve) => localServer.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${localServer.address().port}`;
    try {
      const response = await fetch(`${origin}/api/apps/official`);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.server.length, 1);
      assert.equal(body.server[0].id, "server-app");
      assert.equal(
        body.community[0].entry.startsWith("https://official.test/community-apps/community-app/"),
        true,
      );
      assert.equal(body.server[0].scope, "server");
      assert.equal(body.community[0].scope, "community");
    } finally {
      await new Promise((resolve) => localServer.close(resolve));
      rmSync(localFolder, { recursive: true, force: true });
    }
  });

  it("serves approved package files with the cross-origin sandbox CSP", async () => {
    const localFolder = mkdtempSync(join(tmpdir(), "vertice-app-http-files-"));
    const localStore = createAppStore({ folder: localFolder });
    const { parseAppPackage } = await import("./package.js");
    await localStore.submit(
      await parseAppPackage(zipFor("published", "1.0.0")),
      { id: "admin-1", username: "admin", name: "Admin" },
      { autoApprove: true, scope: "server" },
    );
    const app = localStore.findPublic("published");
    const token = /\/community-apps\/published\/([0-9a-f-]+)\//.exec(app.entry)[1];
    const route = createAppRoutes({
      store: localStore,
      accounts: { profileByAccess: async () => null },
    });
    const localServer = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      route(request, response, url).then((handled) => {
        if (!handled) response.writeHead(404).end();
      });
    });
    await new Promise((resolve) => localServer.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${localServer.address().port}`;
    try {
      const page = await fetch(`${origin}${app.entry}`);
      assert.equal(page.status, 200);
      assert.match(page.headers.get("content-type"), /^text\/html/);
      const csp = page.headers.get("content-security-policy") ?? "";
      assert.match(csp, /connect-src 'none'/);
      assert.match(csp, /frame-ancestors \*/);
      assert.match(page.headers.get("permissions-policy") ?? "", /microphone=\(\)/);
      assert.match(await page.text(), /<h1>Trivia<\/h1>/);

      const asset = await fetch(
        `${origin}/community-apps/published/${token}/style.css`,
      );
      assert.equal(asset.status, 200);
      assert.match(asset.headers.get("content-type"), /^text\/css/);
      assert.equal(await asset.text(), "body { color: red; }");
      const badToken = `${origin}/community-apps/published/00000000-0000-0000-0000-000000000000/style.css`;
      assert.equal((await fetch(badToken)).status, 404);
    } finally {
      await new Promise((resolve) => localServer.close(resolve));
      rmSync(localFolder, { recursive: true, force: true });
    }
  });

  it("collects reviews and reports from signed-in users and shows the score in the catalog", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vertice-app-http-feedback-"));
    const localStore = createAppStore({ folder: dir });
    const { parseAppPackage } = await import("./package.js");
    await localStore.submit(
      await parseAppPackage(zipFor("review-app", "1.0.0", { name: "Review App" })),
      { id: "acc-owner", username: "dono", name: "Dono" },
      { autoApprove: true, scope: "community" },
    );
    const route = createAppRoutes({
      store: localStore,
      accounts: {
        profileByAccess: async (token) =>
          token === "user-token"
            ? {
                id: "acc-user",
                usuario: "marina",
                exibicao: "Marina",
              }
            : null,
      },
    });
    const localServer = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      route(request, response, url).then((handled) => {
        if (!handled) response.writeHead(404).end();
      });
    });
    await new Promise((resolve) => localServer.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${localServer.address().port}`;
    try {
      const empty = await fetch(`${origin}/api/apps/review-app/reviews`);
      assert.equal(empty.status, 200);
      assert.deepEqual((await empty.json()).rating, { average: 0, count: 0 });

      const anonymous = await fetch(`${origin}/api/apps/review-app/reviews`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rating: 5, comment: "Bom" }),
      });
      assert.equal(anonymous.status, 401);
      assert.equal((await anonymous.json()).codigo, "nao-autenticado");

      const review = await fetch(`${origin}/api/apps/review-app/reviews`, {
        method: "POST",
        headers: {
          Authorization: "Bearer user-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ rating: 5, comment: "Adorei" }),
      });
      assert.equal(review.status, 200);
      const reviewed = await review.json();
      assert.deepEqual(reviewed.rating, { average: 5, count: 1 });
      assert.equal(reviewed.review.comment, "Adorei");
      assert.equal(reviewed.myReview.rating, 5);

      const invalidRating = await fetch(`${origin}/api/apps/review-app/reviews`, {
        method: "POST",
        headers: {
          Authorization: "Bearer user-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ rating: 9, comment: "Inválido" }),
      });
      assert.equal(invalidRating.status, 400);

      const catalog = await (await fetch(`${origin}/api/apps`)).json();
      const item = catalog.apps.find((app) => app.id === "review-app");
      assert.deepEqual(item.rating, { average: 5, count: 1 });

      const report = await fetch(`${origin}/api/apps/review-app/reports`, {
        method: "POST",
        headers: {
          Authorization: "Bearer user-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ reason: "Tem um erro" }),
      });
      assert.equal(report.status, 201);
      const reported = await report.json();
      assert.equal(reported.report.status, "open");
      assert.equal(reported.report.reason, "Tem um erro");
      const updatedReport = await fetch(
        `${origin}/api/apps/review-app/reports`,
        {
          method: "POST",
          headers: {
            Authorization: "Bearer user-token",
            "content-type": "application/json",
          },
          body: JSON.stringify({ reason: "Tem um erro maior" }),
        },
      );
      assert.equal(updatedReport.status, 200);
      assert.equal((await updatedReport.json()).updated, true);

      // Built-in apps are valid targets too.
      const builtin = await fetch(`${origin}/api/apps/quiz/reviews`);
      assert.equal(builtin.status, 200);
      const missing = await fetch(`${origin}/api/apps/missing-app/reviews`);
      assert.equal(missing.status, 404);
    } finally {
      await new Promise((resolve) => localServer.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("returns recently used apps in usage order and skips unavailable apps", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vertice-app-http-recent-"));
    const localStore = createAppStore({ folder: dir });
    const { parseAppPackage } = await import("./package.js");
    await localStore.submit(
      await parseAppPackage(zipFor("recent-local", "1.0.0", { name: "Recent Local" })),
      { id: "acc-owner", username: "dono", name: "Dono" },
      { autoApprove: true, scope: "community" },
    );
    const officialApp = {
      id: "official-server-app",
      name: "Oficial do Servidor",
      version: "1.0.0",
      entry: "https://official.test/community-apps/official/app/index.html",
      minPlayers: 1,
      maxPlayers: 8,
      scope: "server",
      source: "server",
    };
    const route = createAppRoutes({
      store: localStore,
      accounts: { profileByAccess: async () => null },
      officialApps: {
        getCatalog: async () => ({
          version: 1,
          revision: 1,
          server: [officialApp],
          community: [],
        }),
        findApp: (id) => (id === officialApp.id ? officialApp : null),
      },
    });
    const localServer = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      route(request, response, url).then((handled) => {
        if (!handled) response.writeHead(404).end();
      });
    });
    await new Promise((resolve) => localServer.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${localServer.address().port}`;
    try {
      await localStore.recordAppUsage("quiz");
      await localStore.recordAppUsage("recent-local");
      await localStore.recordAppUsage("missing-app");
      await localStore.recordAppUsage("official-server-app");
      const response = await fetch(`${origin}/api/apps/recent`);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.deepEqual(
        body.apps.map((app) => app.id),
        ["official-server-app", "recent-local", "quiz"],
      );
      assert.equal(body.apps[0].source, "official-server");
      assert.equal(body.apps[1].source, "community");
      assert.equal(body.apps[2].source, "builtin");
      assert.equal(typeof body.apps[2].lastUsedAt, "number");

      await localStore.suspendApp("quiz", { id: "admin", name: "Admin" }, { kind: "permanent", reason: "Manutenção" });
      const after = await (await fetch(`${origin}/api/apps/recent`)).json();
      assert.deepEqual(
        after.apps.map((app) => app.id),
        ["official-server-app", "recent-local"],
      );
    } finally {
      await new Promise((resolve) => localServer.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps inline upload and moderation in local mode", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vertice-app-http-local-"));
    const localStore = createAppStore({ folder: dir });
    let allow = true;
    const route = createAppRoutes({
      store: localStore,
      allowLocal: () => allow,
    });
    const localServer = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      route(request, response, url).then((handled) => {
        if (!handled) response.writeHead(404).end();
      });
    });
    await new Promise((resolve) => localServer.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${localServer.address().port}`;
    try {
      const empty = await fetch(`${origin}/api/apps`, {
        method: "POST",
        headers: { "content-type": "application/zip" },
        body: Buffer.alloc(1),
      });
      assert.equal(empty.status, 400);
      const upload = await fetch(`${origin}/api/apps`, {
        method: "POST",
        headers: { "content-type": "application/zip" },
        body: zipFor("local-game", "1.0.0", { name: "Local Game" }),
      });
      assert.equal(upload.status, 201);
      assert.equal((await upload.json()).status, "approved");
      const catalog = await (await fetch(`${origin}/api/apps`)).json();
      const item = catalog.apps.find((app) => app.id === "local-game");
      assert.ok(item);
      assert.equal(item.scope, "server");
      assert.match(item.entry, /^\/community-apps\/local-game\//);
      assert.equal((await fetch(`${origin}${item.entry}`)).status, 200);

      const submissions = await (
        await fetch(`${origin}/api/apps/submissions`)
      ).json();
      assert.equal(submissions.canManage, true);
      assert.equal(
        submissions.managed.find((app) => app.id === "local-game").status,
        "approved",
      );
      const disable = await fetch(`${origin}/api/apps/local-game`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ disabled: true }),
      });
      assert.equal(disable.status, 200);
      assert.equal((await fetch(`${origin}${item.entry}`)).status, 404);
      const enable = await fetch(`${origin}/api/apps/local-game`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ disabled: false }),
      });
      assert.equal(enable.status, 200);
      assert.equal((await fetch(`${origin}${item.entry}`)).status, 200);
      const removed = await fetch(`${origin}/api/apps/local-game`, {
        method: "DELETE",
      });
      assert.equal(removed.status, 200);
      assert.equal((await fetch(`${origin}${item.entry}`)).status, 404);

      const huge = await fetch(`${origin}/api/apps`, {
        method: "POST",
        headers: { "content-type": "application/zip" },
        body: Buffer.alloc(APP_PACKAGE_LIMITS.maxPackageBytes + 1),
      });
      assert.equal(huge.status, 413);

      allow = false;
      const denied = await fetch(`${origin}/api/apps`, {
        method: "POST",
        headers: { "content-type": "application/zip" },
        body: zipFor("other-game", "1.0.0", { name: "Other Game" }),
      });
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).codigo, "modo-local");
    } finally {
      await new Promise((resolve) => localServer.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
