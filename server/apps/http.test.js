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

const memberToken = "member-token";
const managerToken = "manager-token";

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

describe("community app HTTP routes", () => {
  let folder;
  let store;
  let server;
  let base;
  let changes = [];

  before(async () => {
    folder = mkdtempSync(join(tmpdir(), "vertice-app-http-"));
    store = createAppStore({ folder });
    const profiles = {
      [memberToken]: {
        id: "member-1",
        exibicao: "Marina",
        dono: false,
        permissoes: [],
      },
      [managerToken]: {
        id: "manager-1",
        exibicao: "Mod",
        dono: false,
        permissoes: ["gerenciar_apps"],
      },
    };
    const accounts = {
      profileByAccess: async (token) => profiles[token] ?? null,
      socketByAccess: async (token) =>
        profiles[token] ? { conta: profiles[token] } : null,
    };
    const handle = createAppRoutes({
      store,
      accounts,
      onChange: (event) => changes.push(event),
    });
    server = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      handle(request, response, url)
        .then((handled) => {
          if (!handled) response.writeHead(404).end();
        })
        .catch((error) => {
          response.writeHead(500).end(String(error));
        });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(folder, { recursive: true, force: true });
  });

  it("reads the public catalog and rejects anonymous uploads", async () => {
    const catalog = await fetch(`${base}/api/apps`);
    assert.equal(catalog.status, 200);
    const body = await catalog.json();
    assert.ok(body.apps.some((app) => app.id === "quiz" && app.source === "builtin"));
    assert.ok(body.apps.every((app) => app.source !== "community"));

    const upload = await fetch(`${base}/api/apps`, {
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: zipFor(),
    });
    assert.equal(upload.status, 401);
    assert.equal((await upload.json()).codigo, "nao-autenticado");

    const submissions = await fetch(`${base}/api/apps/submissions`, {
      headers: { authorization: `Bearer ${memberToken}` },
    });
    assert.equal(submissions.status, 200);
    assert.equal((await submissions.json()).canSubmit, true);
  });

  it("lets a member submit, a manager approve, and serves the package with a sandbox CSP", async () => {
    const upload = await fetch(`${base}/api/apps`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${memberToken}`,
        "content-type": "application/zip",
      },
      body: zipFor(),
    });
    assert.equal(upload.status, 202);
    const uploaded = await upload.json();
    assert.equal(uploaded.status, "pending");
    assert.equal(uploaded.app, null);

    let catalog = await (await fetch(`${base}/api/apps`)).json();
    assert.equal(catalog.apps.some((app) => app.id === "trivia"), false);

    const mine = await (
      await fetch(`${base}/api/apps/submissions`, {
        headers: { authorization: `Bearer ${memberToken}` },
      })
    ).json();
    assert.equal(mine.canManage, false);
    assert.equal(mine.pending.length, 1);
    assert.equal(mine.pending[0].author, "Marina");
    assert.deepEqual(mine.managed, []);

    const forbidden = await fetch(`${base}/api/apps/trivia/approve`, {
      method: "POST",
      headers: { authorization: `Bearer ${memberToken}` },
    });
    assert.equal(forbidden.status, 403);

    const approval = await fetch(`${base}/api/apps/trivia/approve`, {
      method: "POST",
      headers: { authorization: `Bearer ${managerToken}` },
    });
    assert.equal(approval.status, 200);
    const approved = await approval.json();
    assert.equal(approved.app.version, "1.0.0");
    assert.equal(approved.app.author, "Marina");
    assert.ok(changes.some((event) => event.action === "approved" && event.id === "trivia"));

    catalog = await (await fetch(`${base}/api/apps`)).json();
    const item = catalog.apps.find((app) => app.id === "trivia");
    assert.ok(item);
    assert.equal(item.source, "community");
    assert.equal(item.name, "Trivia");

    const page = await fetch(`${base}${item.entry}`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /^text\/html/);
    const csp = page.headers.get("content-security-policy") ?? "";
    assert.match(csp, /connect-src 'none'/);
    assert.match(csp, /script-src 'self' 'unsafe-inline'/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.match(csp, /img-src 'self' data: blob:/);
    assert.match(page.headers.get("permissions-policy") ?? "", /microphone=\(\)/);
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
    assert.match(await page.text(), /<h1>Trivia<\/h1>/);

    const assetUrl = issueEntryAsset(item.entry, "style.css");
    const asset = await fetch(`${base}${assetUrl}`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type"), /^text\/css/);
    assert.equal(await asset.text(), "body { color: red; }");

    // An unknown token or traversal path does not expose package files.
    const badToken = item.entry.replace(/\/[0-9a-f-]+\//, "/00000000-0000-0000-0000-000000000000/");
    assert.equal((await fetch(`${base}${badToken}`)).status, 404);
    const traversal = item.entry.replace(/index\.html$/, "..%2Fcatalog.json");
    assert.equal((await fetch(`${base}${traversal}`)).status, 404);
  });

  it("auto-approves manager uploads, rejects bad packages and moderates published apps", async () => {
    const invalid = await fetch(`${base}/api/apps`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${memberToken}`,
        "content-type": "application/zip",
      },
      body: Buffer.from("not a zip"),
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).codigo, "invalid");

    const huge = await fetch(`${base}/api/apps`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${memberToken}`,
        "content-type": "application/zip",
      },
      body: Buffer.alloc(APP_PACKAGE_LIMITS.maxPackageBytes + 1),
    });
    assert.equal(huge.status, 413);
    assert.equal((await huge.json()).codigo, "too-large");

    const direct = await fetch(`${base}/api/apps`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${managerToken}`,
        "content-type": "application/zip",
      },
      body: zipFor("manager-game", "2.0.0", { name: "Manager Game" }),
    });
    assert.equal(direct.status, 201);
    const directBody = await direct.json();
    assert.equal(directBody.status, "approved");
    let catalog = await (await fetch(`${base}/api/apps`)).json();
    assert.ok(catalog.apps.some((app) => app.id === "manager-game"));

    // Another version submitted by the member waits for approval.
    const pending = await fetch(`${base}/api/apps`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${memberToken}`,
        "content-type": "application/zip",
      },
      body: zipFor("manager-game", "2.1.0", { name: "Manager Game" }),
    });
    assert.equal(pending.status, 202);
    const before = await (await fetch(`${base}/api/apps`)).json();
    assert.equal(
      before.apps.find((app) => app.id === "manager-game").version,
      "2.0.0",
    );

    const managed = await (
      await fetch(`${base}/api/apps/submissions`, {
        headers: { authorization: `Bearer ${managerToken}` },
      })
    ).json();
    assert.equal(managed.canManage, true);
    assert.equal(managed.pending.length, 1);
    assert.equal(
      managed.managed.find((item) => item.id === "manager-game").pendingVersion,
      "2.1.0",
    );

    const rejected = await fetch(`${base}/api/apps/manager-game/reject`, {
      method: "POST",
      headers: { authorization: `Bearer ${managerToken}` },
    });
    assert.equal(rejected.status, 200);
    assert.equal((await rejected.json()).removed, false);

    const disable = await fetch(`${base}/api/apps/manager-game`, {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${managerToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ disabled: true }),
    });
    assert.equal(disable.status, 200);
    catalog = await (await fetch(`${base}/api/apps`)).json();
    assert.equal(catalog.apps.some((app) => app.id === "manager-game"), false);
    const entry = directBody.app.entry;
    assert.equal((await fetch(`${base}${entry}`)).status, 404);

    const enable = await fetch(`${base}/api/apps/manager-game`, {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${managerToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ disabled: false }),
    });
    assert.equal(enable.status, 200);
    assert.equal((await fetch(`${base}${entry}`)).status, 200);

    const removed = await fetch(`${base}/api/apps/manager-game`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${managerToken}` },
    });
    assert.equal(removed.status, 200);
    assert.equal((await fetch(`${base}${entry}`)).status, 404);
  });

  it("trusts the local host in local mode and blocks remote callers", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vertice-app-http-local-"));
    const localStore = createAppStore({ folder: dir });
    let allow = true;
    const handle = createAppRoutes({
      store: localStore,
      allowLocal: () => allow,
    });
    const localServer = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      handle(request, response, url)
        .then((handled) => {
          if (!handled) response.writeHead(404).end();
        })
        .catch((error) => response.writeHead(500).end(String(error)));
    });
    await new Promise((resolve) => localServer.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${localServer.address().port}`;
    try {
      const upload = await fetch(`${origin}/api/apps`, {
        method: "POST",
        headers: { "content-type": "application/zip" },
        body: zipFor("local-game", "1.0.0", { name: "Local Game" }),
      });
      assert.equal(upload.status, 201);
      assert.equal((await upload.json()).status, "approved");
      const catalog = await (await fetch(`${origin}/api/apps`)).json();
      assert.ok(catalog.apps.some((app) => app.id === "local-game"));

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

function issueEntryAsset(entry, file) {
  return entry.replace(/[^/]+$/, file);
}
