import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { createAdmin } from "./admin.js";
import { createLog } from "./log.js";
import { AccountError } from "../accounts/service.js";
import { createThemeStore } from "../themes/store.js";
import { createZip } from "../../shared/zip.js";

const folders = [];
const openPanels = [];
after(async () => {
  for (const a of openPanels) await a.close();
  folders.forEach((p) => rmSync(p, { recursive: true, force: true }));
});

async function start(options = {}) {
  const folder = mkdtempSync(join(tmpdir(), "admin-"));
  folders.push(folder);
  const log = createLog();
  const admin = createAdmin({ log, password: "segredo", ...options });
  const { porta } = await admin.open({ porta: 0, host: "127.0.0.1" });
  openPanels.push(admin);
  const base = `http://127.0.0.1:${porta}`;
  const basic = "Basic " + Buffer.from("admin:segredo").toString("base64");
  const request = (path, init = {}) =>
    fetch(base + path, { ...init, headers: { authorization: basic, ...init.headers } });
  return { admin, log, base, request, basic };
}
const brand = { "x-vertice-admin": "1" };

async function startUpdater({ check = null } = {}) {
  const requests = [];
  let activeUpdate;
  const updated = new Promise((resolve) => {
    activeUpdate = resolve;
  });
  const server = http.createServer((request, response) => {
    requests.push({
      method: request.method,
      url: request.url,
      authorization: request.headers.authorization,
    });
    if (request.url === "/v1/metrics") {
      response.writeHead(200, { "Content-Type": "text/plain" });
      response.end("watchtower_scans_total 1\n");
      return;
    }
    if (request.url === "/v1/check" && request.method === "POST") {
      if (check) {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify(check));
      } else {
        response.writeHead(404);
        response.end();
      }
      return;
    }
    if (request.url === "/v1/update" && request.method === "POST") {
      response.writeHead(200, { "Content-Type": "text/plain" });
      response.end("ok\n");
      activeUpdate();
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: server.address().port, requests, updated };
}

describe("admin panel", () => {
  it("manages event themes: create, upload, force and delete", async () => {
    const folder = mkdtempSync(join(tmpdir(), "admin-themes-"));
    folders.push(folder);
    const themes = createThemeStore({ folder });
    const { request } = await start({ themes });

    const created = await request("/api/themes", {
      method: "POST",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({ name: "Winter", theme: { background: { kind: "solid", color: "#001122" } } }),
    });
    assert.equal(created.status, 201);
    const { theme } = await created.json();

    const upload = await request(`/api/themes/${theme.id}/asset?kind=background`, {
      method: "POST",
      headers: { "content-type": "image/webp", ...brand },
      body: Buffer.from("image"),
    });
    assert.equal(upload.status, 201);

    const list = await (await request("/api/themes")).json();
    assert.equal(list.themes[0].name, "Winter");
    assert.equal(list.themes[0].assets.background.mime, "image/webp");

    const forced = await request(`/api/themes/${theme.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({ forced: true }),
    });
    assert.equal((await forced.json()).theme.forced, true);

    const removed = await request(`/api/themes/${theme.id}`, {
      method: "DELETE",
      headers: brand,
    });
    assert.equal(removed.status, 200);
  });

  it("accepts large advanced theme CSS through create and update", async () => {
    const folder = mkdtempSync(join(tmpdir(), "admin-themes-advanced-"));
    folders.push(folder);
    const themes = createThemeStore({ folder });
    const { request } = await start({ themes });
    const css = ".sidebar { color: #123456; }\n".repeat(2500);
    assert.ok(css.length > 32 * 1024);
    const advanced = { css, motion: "bloom", profile: "xp", colorway: "pink" };

    const created = await request("/api/themes", {
      method: "POST",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({
        name: "Advanced",
        theme: {
          background: { kind: "solid", color: "#001122" },
          advanced,
        },
      }),
    });
    assert.equal(created.status, 201);
    const { theme } = await created.json();
    assert.deepEqual(theme.theme.advanced, advanced);

    const updatedCss = ".room-glyph { border-radius: 8px; }\n".repeat(2500);
    const updated = await request(`/api/themes/${theme.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({
        theme: {
          background: { kind: "solid", color: "#001122" },
          advanced: { ...advanced, css: updatedCss },
        },
      }),
    });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).theme.theme.advanced.css, updatedCss);

    const invalid = await request(`/api/themes/${theme.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({
        theme: {
          background: { kind: "solid", color: "#001122" },
          advanced: { css: "@import url(https://x.test/a.css);", motion: "fade" },
        },
      }),
    });
    assert.equal(invalid.status, 400);
  });

  it("duplicates an event theme with a new id", async () => {
    const folder = mkdtempSync(join(tmpdir(), "admin-themes-copy-"));
    folders.push(folder);
    const themes = createThemeStore({ folder });
    const { request } = await start({ themes });
    const startsAt = Date.now() + 60_000;
    const created = await request("/api/themes", {
      method: "POST",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({
        name: "Original",
        startsAt,
        theme: { background: { kind: "solid", color: "#001122" } },
      }),
    });
    const { theme } = await created.json();
    const duplicated = await request(`/api/themes/${theme.id}/duplicate`, {
      method: "POST",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({ name: "Cópia" }),
    });
    assert.equal(duplicated.status, 201);
    const body = await duplicated.json();
    assert.notEqual(body.theme.id, theme.id);
    assert.equal(body.theme.name, "Cópia");
    assert.equal(body.theme.startsAt, startsAt);
  });

  it("imports legacy JSON and ZIP theme packages with assets", async () => {
    const folder = mkdtempSync(join(tmpdir(), "admin-import-"));
    folders.push(folder);
    const themes = createThemeStore({ folder });
    const { request } = await start({ themes });

    const legacyPayload = {
      format: "vertice-theme",
      version: 1,
      theme: {
        name: "Legado Admin",
        background: { kind: "media", mime: "image/png" },
        overlay: 12,
        blur: 0,
        fit: "cover",
        position: "center",
        advanced: { css: ".a { color: red; }", motion: "fade" },
        soundOverrides: {
          leave: { kind: "builtin", file: "leave.mp3" },
        },
      },
      assets: {
        background: {
          mime: "image/png",
          name: "bg.png",
          data: Buffer.from("BG").toString("base64"),
        },
        sounds: {
          join: {
            mime: "audio/wav",
            name: "join.wav",
            data: Buffer.from("SND").toString("base64"),
          },
        },
      },
    };
    const legacyReply = await request("/api/themes/import", {
      method: "POST",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify(legacyPayload),
    });
    assert.equal(legacyReply.status, 201);
    let list = await (await request("/api/themes")).json();
    const legacy = list.themes.find((item) => item.name === "Legado Admin");
    assert.ok(legacy);
    assert.equal(legacy.theme.overlay, 12);
    assert.equal(legacy.assets.background.mime, "image/png");
    const legacyPublic = (await themes.publicList()).themes.find(
      (item) => item.name === "Legado Admin",
    );
    assert.ok(legacyPublic);
    assert.equal(legacyPublic.overlay, 12);
    assert.equal(legacyPublic.background.kind, "media");
    assert.match(legacyPublic.background.url, /^\/themes\//);
    const backgroundReply = await request(legacyPublic.background.url);
    assert.equal(backgroundReply.status, 200);
    assert.equal(Buffer.from(await backgroundReply.arrayBuffer()).toString(), "BG");
    assert.equal(legacyPublic.soundOverrides.join.kind, "url");
    assert.deepEqual(legacyPublic.soundOverrides.leave, {
      kind: "builtin",
      file: "leave.mp3",
    });
    const soundReply = await request(legacyPublic.soundOverrides.join.url);
    assert.equal(Buffer.from(await soundReply.arrayBuffer()).toString(), "SND");

    const manifest = {
      format: "vertice-theme",
      version: 2,
      theme: {
        name: "Zip Admin",
        background: { kind: "solid", color: "#112233" },
        overlay: 0,
        blur: 0,
        fit: "cover",
        position: "center",
        advanced: {
          css: ".b { background-image: url([0]); }",
          motion: "fade",
          assets: [{ id: "asset-0", name: "pic.png", mime: "image/png" }],
        },
        soundOverrides: {},
      },
      assets: {
        advanced: [
          {
            mime: "image/png",
            name: "pic.png",
            file: "assets/images/000.png",
          },
        ],
      },
    };
    const zip = createZip([
      {
        name: "theme.json",
        data: Buffer.from(JSON.stringify(manifest)),
      },
      { name: "assets/images/000.png", data: Buffer.from("ZIPIMG") },
    ]);
    const zipReply = await request("/api/themes/import", {
      method: "POST",
      headers: { "content-type": "application/zip", ...brand },
      body: Buffer.from(zip),
    });
    assert.equal(zipReply.status, 201);
    list = await (await request("/api/themes")).json();
    const imported = list.themes.find((item) => item.name === "Zip Admin");
    assert.ok(imported);
    assert.equal(imported.theme.advanced.assets.length, 1);
    const importedPublic = (await themes.publicList()).themes.find(
      (item) => item.name === "Zip Admin",
    );
    assert.ok(importedPublic);
    assert.equal(importedPublic.advanced.assets.length, 1);
    assert.match(importedPublic.advanced.assets[0].url, /^\/themes\//);
    const imageReply = await request(importedPublic.advanced.assets[0].url);
    assert.equal(
      Buffer.from(await imageReply.arrayBuffer()).toString(),
      "ZIPIMG",
    );

    const invalid = await request("/api/themes/import", {
      method: "POST",
      headers: { "content-type": "application/zip", ...brand },
      body: "not a zip",
    });
    assert.equal(invalid.status, 400);
  });

  it("without a configured password, it does not even open", () => {
    assert.throws(() => createAdmin({ log: createLog(), password: "" }), /senha/i);
  });

  it("requires the password: without it, 401 asking for login; wrong too; the right one enters", async () => {
    const { base, request } = await start();
    const without = await fetch(base + "/");
    assert.equal(without.status, 401);
    assert.equal(without.headers.get("x-vertice-admin-build"), "2026-12-14-server3");
    assert.match(without.headers.get("www-authenticate"), /Basic/);
    const errada = await fetch(base + "/", { headers: { authorization: "Basic " + Buffer.from("admin:outra").toString("base64") } });
    assert.equal(errada.status, 401);
    const certa = await request("/");
    assert.equal(certa.status, 200);
    assert.match(await certa.text(), /<title[^>]*>.*Vértice/);
  });

  it("rejects an outside Host (DNS rebinding) even with the right password", async () => {
    const { base, basic } = await start();
    const { porta } = { porta: new URL(base).port };
    const status = await new Promise((resolver, rejeitar) => {
      const pedido = http.request({ host: "127.0.0.1", port: porta, path: "/", headers: { authorization: basic, host: "atacante.exemplo" } }, (r) => {
        r.resume();
        resolver(r.statusCode);
      });
      pedido.on("error", rejeitar);
      pedido.end();
    });
    assert.equal(status, 403);
  });

  it("with hostsPermitidos '*', serves any Host — the password still applies", async () => {
    const { base, basic } = await start({ allowedHosts: ["*"] });
    const port = new URL(base).port;
    const request = (headers) =>
      new Promise((resolver, rejeitar) => {
        const p = http.request({ host: "127.0.0.1", port: port, path: "/", headers }, (r) => {
          r.resume();
          resolver(r.statusCode);
        });
        p.on("error", rejeitar);
        p.end();
      });
    assert.equal(await request({ authorization: basic, host: "192.168.31.2:8081" }), 200);
    assert.equal(await request({ host: "192.168.31.2:8081" }), 401);
  });

  it("a login failure becomes an event in the log — and the password never", async () => {
    const { base, log } = await start();
    await fetch(base + "/", { headers: { authorization: "Basic " + Buffer.from("admin:tentativa-errada").toString("base64") } });
    const events = log.recent({ busca: "admin" });
    assert.ok(events.some((e) => e.nivel === "aviso" && /login/i.test(e.mensagem)));
    assert.equal(JSON.stringify(log.recent()).includes("tentativa-errada"), false);
  });

  it("logs: list with filters", async () => {
    const { request, log } = await start();
    log.info("sala", "ana entrou");
    log.error("sala", "bia caiu");
    const all = await (await request("/api/logs")).json();
    assert.ok(all.eventos.some((e) => e.mensagem === "bia caiu"));
    const so = await (await request("/api/logs?nivel=erro&busca=bia")).json();
    assert.deepEqual(so.eventos.map((e) => e.mensagem), ["bia caiu"]);
  });

  it("live logs (SSE): the new event arrives", async () => {
    const { request, log } = await start();
    const resposta = await request("/api/logs/ao-vivo");
    assert.match(resposta.headers.get("content-type"), /text\/event-stream/);
    const leitor = resposta.body.getReader();
    log.info("sala", "evento ao vivo");
    let text = "";
    const decoder = new TextDecoder();
    for (let i = 0; i < 20 && !text.includes("evento ao vivo"); i++) {
      const { value, done } = await leitor.read();
      if (done) break;
      text += decoder.decode(value);
    }
    await leitor.cancel();
    assert.match(text, /evento ao vivo/);
  });

  it("route that does not exist: 404", async () => {
    const { request } = await start();
    assert.equal((await request("/nao-existe")).status, 404);
  });
});

describe("admin server tab", () => {
  it("reports the installed version and triggers the updater after responding", async () => {
    const updater = await startUpdater();
    try {
      const { request, log } = await start({
        version: "2.10.1",
        activeRooms: () => 2,
        update: {
          url: `http://127.0.0.1:${updater.port}`,
          token: "segredo-do-updater",
        },
      });
      const info = await (await request("/api/server")).json();
      assert.equal(info.versao, "2.10.1");
      assert.equal(info.salasAtivas, 2);
      assert.equal(info.atualizacao.habilitada, true);

      const resposta = await request("/api/server/update", {
        method: "POST",
        headers: brand,
      });
      assert.equal(resposta.status, 202);
      assert.deepEqual(await resposta.json(), { ok: true, versao: "2.10.1" });

      await updater.updated;
      assert.ok(
        updater.requests.some(
          (entry) =>
            entry.url === "/v1/metrics" &&
            entry.authorization === "Bearer segredo-do-updater",
        ),
      );
      assert.ok(
        updater.requests.some(
          (entry) => entry.url === "/v1/update" && entry.method === "POST",
        ),
      );
      assert.ok(
        log.recent().some((event) => /server update requested/.test(event.mensagem)),
        "the request is written to the admin log",
      );
    } finally {
      await new Promise((resolve) => updater.server.close(resolve));
    }
  });

  it("reports an available update from the Watchtower check endpoint", async () => {
    const updater = await startUpdater({
      check: {
        containers: [
          {
            name: "vertice-vertice-1",
            image: "ghcr.io/team-vertice/vertice-server:latest",
            update_available: true,
          },
        ],
        count: 1,
      },
    });
    try {
      const { request } = await start({
        version: "2.15.5",
        update: {
          url: `http://127.0.0.1:${updater.port}`,
          token: "segredo-do-updater",
        },
        latestVersion: async () => "2.15.6",
      });
      const info = await (await request("/api/server")).json();
      assert.equal(info.atualizacao.habilitada, true);
      assert.equal(info.atualizacao.disponivel, true);
      assert.equal(info.atualizacao.versaoDisponivel, "2.15.6");
      assert.ok(info.atualizacao.verificadoEm > 0);
      assert.ok(
        updater.requests.some(
          (entry) =>
            entry.url === "/v1/check" &&
            entry.method === "POST" &&
            entry.authorization === "Bearer segredo-do-updater",
        ),
      );
      await request("/api/server");
      assert.equal(
        updater.requests.filter((entry) => entry.url === "/v1/check").length,
        1,
        "the check result is cached briefly",
      );
    } finally {
      await new Promise((resolve) => updater.server.close(resolve));
    }
  });

  it("reports up to date when Watchtower says there is no new image", async () => {
    const updater = await startUpdater({
      check: {
        containers: [{ name: "vertice-vertice-1", update_available: false }],
        count: 1,
      },
    });
    try {
      const { request } = await start({
        version: "2.15.5",
        update: {
          url: `http://127.0.0.1:${updater.port}`,
          token: "segredo-do-updater",
        },
        latestVersion: async () => "2.15.6",
      });
      const info = await (await request("/api/server")).json();
      assert.equal(info.atualizacao.disponivel, false);
      assert.equal(info.atualizacao.versaoDisponivel, null);
    } finally {
      await new Promise((resolve) => updater.server.close(resolve));
    }
  });

  it("falls back to the latest release version when /v1/check is not exposed", async () => {
    const updater = await startUpdater();
    try {
      const { request } = await start({
        version: "2.15.5",
        update: {
          url: `http://127.0.0.1:${updater.port}`,
          token: "segredo-do-updater",
        },
        latestVersion: async () => "2.15.6",
      });
      const info = await (await request("/api/server")).json();
      assert.equal(info.atualizacao.habilitada, true);
      assert.equal(info.atualizacao.disponivel, true);
      assert.equal(info.atualizacao.versaoDisponivel, "2.15.6");
      assert.equal(info.atualizacao.fonte, "versao");
    } finally {
      await new Promise((resolve) => updater.server.close(resolve));
    }
  });

  it("keeps the button disabled when no updater is configured", async () => {
    const { request } = await start({ version: "2.10.1" });
    const info = await (await request("/api/server")).json();
    assert.equal(info.versao, "2.10.1");
    assert.equal(info.atualizacao.habilitada, false);
    const resposta = await request("/api/server/update", {
      method: "POST",
      headers: brand,
    });
    assert.equal(resposta.status, 503);
    assert.equal((await resposta.json()).codigo, "atualizacao-indisponivel");
  });

  it("requires the anti-CSRF header to request an update", async () => {
    const { request } = await start({
      version: "2.10.1",
      update: { url: "http://127.0.0.1:9", token: "token" },
    });
    const resposta = await request("/api/server/update", { method: "POST" });
    assert.equal(resposta.status, 403);
  });
});

describe("admin users tab", () => {
  const usuario = {
    id: "u1",
    usuario: "ana",
    exibicao: "Ana",
    email: null,
    dono: false,
    cargo: null,
    comSenha: true,
    online: true,
    criadaEm: 1_700_000_000_000,
  };

  function fakeAccounts(overrides = {}) {
    const calls = [];
    const accounts = {
      adminList: async () => [usuario],
      adminUpdate: async (id, changes) => {
        calls.push({ id, changes });
        const { senha: _senha, ...visible } = changes;
        return { ...usuario, ...visible, id };
      },
      ...overrides,
    };
    return { accounts, calls };
  }

  it("lists accounts from the accounts module", async () => {
    const { accounts } = fakeAccounts();
    const { request } = await start({ accounts });
    const resposta = await request("/api/usuarios");
    assert.equal(resposta.status, 200);
    const { usuarios } = await resposta.json();
    assert.equal(usuarios.length, 1);
    assert.equal(usuarios[0].usuario, "ana");
    assert.equal(usuarios[0].online, true);
  });

  it("without accounts (local mode), the tab is unavailable", async () => {
    const { request } = await start();
    const resposta = await request("/api/usuarios");
    assert.equal(resposta.status, 409);
    assert.equal((await resposta.json()).codigo, "sem-contas");
  });

  it("updates the name and password with the admin header, never echoing the password", async () => {
    const { accounts, calls } = fakeAccounts();
    const { request, log } = await start({ accounts });
    const resposta = await request("/api/usuarios/u1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...brand },
      body: JSON.stringify({
        exibicao: "Ana Maria",
        senha: "nova-senha-123",
      }),
    });
    assert.equal(resposta.status, 200);
    assert.deepEqual(calls[0], {
      id: "u1",
      changes: { exibicao: "Ana Maria", senha: "nova-senha-123" },
    });
    const { usuario: atualizado } = await resposta.json();
    assert.equal(atualizado.exibicao, "Ana Maria");
    assert.equal("senha" in atualizado, false);
    assert.equal(JSON.stringify(log.recent()).includes("nova-senha-123"), false);
  });

  it("requires the anti-CSRF header for a password change", async () => {
    const { accounts, calls } = fakeAccounts();
    const { request } = await start({ accounts });
    const resposta = await request("/api/usuarios/u1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ senha: "nova-senha-123" }),
    });
    assert.equal(resposta.status, 403);
    assert.deepEqual(calls, []);
  });

  it("returns the account validation error as 400", async () => {
    const { accounts } = fakeAccounts({
      adminUpdate: async () => {
        throw new AccountError("Já existe alguém com esse nome de exibição.", "conflito");
      },
    });
    const { request } = await start({ accounts });
    const resposta = await request("/api/usuarios/u1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...brand },
      body: JSON.stringify({ exibicao: "Ana Maria" }),
    });
    assert.equal(resposta.status, 400);
    const corpo = await resposta.json();
    assert.equal(corpo.codigo, "conflito");
    assert.match(corpo.erro, /nome de exibição/);
  });

  it("rejects an empty change", async () => {
    const { accounts } = fakeAccounts();
    const { request } = await start({ accounts });
    const resposta = await request("/api/usuarios/u1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...brand },
      body: "{}",
    });
    assert.equal(resposta.status, 400);
    assert.equal((await resposta.json()).codigo, "invalido");
  });
});

describe("bots contract on the admin port", () => {
  it("serves the reference and both contracts, with the panel password", async () => {
    const { request } = await start();

    const docs = await request("/api/bots/docs");
    assert.equal(docs.status, 200);
    assert.match(docs.headers.get("content-type"), /text\/html/);
    const html = await docs.text();
    assert.match(html, /bots contract/);
    // Self-sufficient: no scripting or outside styling (neither does the panel).
    assert.equal(/https?:\/\/[^"']+\.(js|css)/.test(html), false);

    const openapi = await request("/api/bots/openapi.json");
    assert.equal(openapi.status, 200);
    const spec = await openapi.json();
    assert.equal(spec.openapi, "3.1.0");
    assert.equal(spec.info.version, "2026-11");
    assert.ok(spec.paths["/api/bots/channels/{code}/messages"]);
    // The documentation is not the bot's API route: it does not appear in the contract.
    assert.equal(spec.paths["/api/bots/docs"], undefined);

    const asyncapi = await request("/api/bots/asyncapi.json");
    assert.equal(asyncapi.status, 200);
    assert.ok((await asyncapi.json()).components.messages.messageCreated);
  });

  it("without the panel password, no contract", async () => {
    const { base } = await start();
    for (const path of ["/api/bots/docs", "/api/bots/openapi.json", "/api/bots/asyncapi.json"]) {
      const resposta = await fetch(base + path);
      assert.equal(resposta.status, 401, path);
    }
  });
});
