import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createZip } from "../../shared/zip.js";
import { createAppAudit } from "../apps/audit.js";
import { createAppStore } from "../apps/store.js";
import { createDeveloperPanel } from "./panel.js";
import { createDeveloperStore } from "./store.js";

const BR_ADDRESS = {
  country: "BR",
  postalCode: "01000-000",
  street: "Rua das Flores",
  number: "123",
  complement: "Sala 4",
  neighborhood: "Centro",
  city: "São Paulo",
  region: "SP",
};

function packageZip(id, version = "1.0.0", extra = {}) {
  return Buffer.from(
    createZip([
      {
        name: "vertice-app.json",
        data: Buffer.from(
          JSON.stringify({
            format: "vertice-app",
            id,
            name: extra.name ?? "App Teste",
            description: "Teste do painel",
            version,
            entry: "index.html",
            icon: "🧪",
            color: "#7dd3fc",
            maxPlayers: 6,
          }),
        ),
      },
      {
        name: "index.html",
        data: Buffer.from(
          `<!doctype html><link rel="stylesheet" href="style.css"><h1>${id} ${version}</h1><script src="app.js"></script>`,
        ),
      },
      { name: "style.css", data: Buffer.from("body { color: white; }") },
      { name: "app.js", data: Buffer.from(`window.version = "${version}";`) },
    ]),
  );
}

describe("developer panel", () => {
  let folder;
  let appStore;
  let developerStore;
  let audit;
  let panel;
  let base;
  const changes = [];
  const profiles = {
    dev: {
      id: "acc-dev",
      usuario: "dev",
      exibicao: "Dev Um",
      email: "dev@example.test",
      dono: false,
      permissoes: [],
    },
    admin: {
      id: "acc-admin",
      usuario: "admin",
      exibicao: "Admin",
      email: "admin@example.test",
      dono: true,
      permissoes: ["administrador"],
    },
  };
  const accounts = {
    async panelLogin({ username, password }) {
      if (password !== "senha-boa-123") {
        const error = new Error("Nome ou senha incorretos.");
        error.code = "credencial";
        throw error;
      }
      return profiles[username] ?? null;
    },
    async profileById(accountId) {
      return Object.values(profiles).find((p) => p.id === accountId) ?? null;
    },
  };

  before(async () => {
    folder = mkdtempSync(join(tmpdir(), "vertice-developer-panel-"));
    audit = createAppAudit({ folder });
    appStore = createAppStore({ folder, audit });
    developerStore = createDeveloperStore({ folder, audit });
    panel = createDeveloperPanel({
      accounts,
      appStore,
      developerStore,
      audit,
      version: "2.17.1",
      allowedHosts: ["localhost", "127.0.0.1"],
      onCatalogChange: (event) => changes.push(event),
    });
    const opened = await panel.open({ porta: 0, host: "127.0.0.1" });
    base = `http://127.0.0.1:${opened.porta}`;
  });

  after(async () => {
    await panel.close();
    rmSync(folder, { recursive: true, force: true });
  });

  async function request(path, {
    cookie = "",
    method = "GET",
    json,
    body,
    headers = {},
    csrf = true,
  } = {}) {
    const finalHeaders = { ...headers };
    if (csrf) finalHeaders["x-vertice-developer"] = "1";
    if (cookie) finalHeaders.cookie = cookie;
    if (json !== undefined) finalHeaders["content-type"] = "application/json";
    return fetch(`${base}${path}`, {
      method,
      headers: finalHeaders,
      body:
        json !== undefined
          ? JSON.stringify(json)
          : body !== undefined
            ? body
            : undefined,
    });
  }

  async function login(username, password = "senha-boa-123") {
    const response = await request("/api/login", {
      method: "POST",
      json: { username, password },
    });
    assert.equal(response.status, 200);
    const setCookie = response.headers.get("set-cookie") ?? "";
    return {
      cookie: setCookie.split(";")[0],
      body: await response.json(),
    };
  }

  it("logs in with the server account, requires CSRF header and blocks non-approved upload", async () => {
    const noCsrf = await request("/api/login", {
      method: "POST",
      json: { username: "dev", password: "senha-boa-123" },
      csrf: false,
    });
    assert.equal(noCsrf.status, 403);
    const wrong = await request("/api/login", {
      method: "POST",
      json: { username: "dev", password: "wrong" },
    });
    assert.equal(wrong.status, 401);

    const { cookie, body } = await login("dev");
    assert.equal(body.authenticated, true);
    assert.equal(body.canSubmit, false);
    assert.equal(body.developer, null);

    const upload = await request("/api/apps", {
      cookie,
      method: "POST",
      body: packageZip("blocked"),
      headers: { "content-type": "application/zip" },
    });
    assert.equal(upload.status, 403);
    assert.equal((await upload.json()).codigo, "developer-required");

    const session = await request("/api/session", { cookie });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).canSubmit, false);
  });

  it("requests developer access with full name, email and physical address, then admin approves", async () => {
    const { cookie } = await login("dev");
    const invalid = await request("/api/developer/request", {
      cookie,
      method: "POST",
      json: {
        fullName: "Dev Um",
        email: "not-an-email",
        address: { ...BR_ADDRESS, street: "Rua A" },
      },
    });
    assert.equal(invalid.status, 400);
    const created = await request("/api/developer/request", {
      cookie,
      method: "POST",
      json: {
        fullName: "Dev Um Completo",
        email: "dev@example.test",
        address: BR_ADDRESS,
      },
    });
    assert.equal(created.status, 200);
    const pending = await created.json();
    assert.equal(pending.developer.status, "pending");
    assert.equal(pending.developer.fullName, "Dev Um Completo");
    assert.equal(pending.developer.addressData.country, "BR");
    assert.equal(pending.developer.addressData.postalCode, "01000-000");
    assert.equal(pending.developer.addressData.street, "Rua das Flores");
    assert.match(pending.developer.address, /Rua das Flores/);

    const adminLogin = await login("admin");
    assert.equal(adminLogin.body.account.isAdmin, true);
    assert.equal(adminLogin.body.canSubmit, true);
    assert.equal(adminLogin.body.scope, "server");

    const list = await request("/api/admin/developers", {
      cookie: adminLogin.cookie,
    });
    assert.equal(list.status, 200);
    const developers = (await list.json()).developers;
    const target = developers.find((item) => item.username === "dev");
    assert.equal(target.address.includes("Rua das Flores"), true);
    assert.equal(target.addressData.neighborhood, "Centro");
    assert.equal(target.addressData.city, "São Paulo");
    assert.equal(target.email, "dev@example.test");

    const forbidden = await request(
      `/api/admin/developers/${encodeURIComponent("acc-dev")}/approve`,
      { cookie, method: "POST" },
    );
    assert.equal(forbidden.status, 403);

    const approved = await request(
      `/api/admin/developers/${encodeURIComponent("acc-dev")}/approve`,
      { cookie: adminLogin.cookie, method: "POST" },
    );
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).developer.status, "approved");

    const session = await request("/api/session", { cookie });
    const data = await session.json();
    assert.equal(data.canSubmit, true);
    assert.equal(data.scope, "community");
  });

  it("lets the developer update personal data with a complete country address", async () => {
    const dev = await login("dev");
    const admin = await login("admin");

    const invalidPostal = await request("/api/developer/profile", {
      cookie: dev.cookie,
      method: "PUT",
      json: {
        fullName: "Dev Um Completo",
        email: "dev@example.test",
        address: { ...BR_ADDRESS, postalCode: "123" },
      },
    });
    assert.equal(invalidPostal.status, 400);
    assert.match((await invalidPostal.json()).erro, /Código postal/);

    const missingFields = await request("/api/developer/profile", {
      cookie: dev.cookie,
      method: "PUT",
      json: {
        fullName: "Dev Um Completo",
        email: "dev@example.test",
        address: "Rua antiga",
      },
    });
    assert.equal(missingFields.status, 400);

    const updatedAddress = {
      country: "PT",
      postalCode: "1000-100",
      street: "Avenida da Liberdade",
      number: "42",
      complement: "2.º andar",
      neighborhood: "Santo António",
      city: "Lisboa",
      region: "Lisboa",
    };
    const updated = await request("/api/developer/profile", {
      cookie: dev.cookie,
      method: "PUT",
      json: {
        fullName: "Dev Um Editado",
        email: "novo@example.test",
        address: updatedAddress,
      },
    });
    assert.equal(updated.status, 200);
    const body = await updated.json();
    assert.equal(body.developer.fullName, "Dev Um Editado");
    assert.equal(body.developer.email, "novo@example.test");
    assert.deepEqual(body.developer.addressData, updatedAddress);
    assert.match(body.developer.address, /Avenida da Liberdade/);
    assert.match(body.developer.address, /Lisboa/);

    const list = await (
      await request("/api/admin/developers", { cookie: admin.cookie })
    ).json();
    const target = list.developers.find((item) => item.username === "dev");
    assert.equal(target.fullName, "Dev Um Editado");
    assert.equal(target.addressData.postalCode, "1000-100");

    const audit = await (
      await request("/api/admin/audit", { cookie: admin.cookie })
    ).json();
    assert.ok(
      audit.events.some((event) => event.action === "developer_profile_updated"),
    );

    // Restore the original contact data for the following tests.
    const restored = await request("/api/developer/profile", {
      cookie: dev.cookie,
      method: "PUT",
      json: {
        fullName: "Dev Um Completo",
        email: "dev@example.test",
        address: BR_ADDRESS,
      },
    });
    assert.equal(restored.status, 200);
  });

  it("submits, rejects, resubmits and approves a community publish request with download and sandbox preview", async () => {
    const dev = await login("dev");
    const admin = await login("admin");
    const zip = packageZip("community-app", "1.0.0");

    const firstUpload = await request("/api/apps", {
      cookie: dev.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: zip,
    });
    assert.equal(firstUpload.status, 202);
    const firstRequest = (await firstUpload.json()).request;
    assert.equal(firstRequest.kind, "publish");
    assert.equal(firstRequest.scope, "community");
    assert.equal(firstRequest.status, "pending");

    const adminRequests = await request("/api/admin/requests", {
      cookie: admin.cookie,
    });
    assert.equal(adminRequests.status, 200);
    const queue = (await adminRequests.json()).requests;
    const item = queue.find((entry) => entry.id === firstRequest.id);
    assert.equal(item.developer.fullName, "Dev Um Completo");
    assert.equal(item.developer.email, "dev@example.test");
    assert.match(item.developer.address, /Rua das Flores/);
    assert.equal(item.hasPackage, true);

    const download = await request(
      `/api/requests/${firstRequest.id}/download`,
      { cookie: admin.cookie },
    );
    assert.equal(download.status, 200);
    assert.equal(download.headers.get("content-type"), "application/zip");
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), zip);
    const devDownload = await request(
      `/api/requests/${firstRequest.id}/download`,
      { cookie: dev.cookie },
    );
    assert.equal(devDownload.status, 200);

    const previewToken = item.previewToken;
    assert.ok(previewToken);
    // Preview works in a sandboxed iframe without cookies (opaque origin), but
    // only with the unguessable token returned to administrators.
    const preview = await request(
      `/preview/${firstRequest.id}/${previewToken}/index.html`,
      { csrf: false },
    );
    assert.equal(preview.status, 200);
    assert.match(preview.headers.get("content-type"), /^text\/html/);
    assert.match(
      preview.headers.get("content-security-policy") ?? "",
      /connect-src 'none'/,
    );
    assert.match(await preview.text(), /community-app 1.0.0/);
    const previewScript = await request(
      `/preview/${firstRequest.id}/${previewToken}/app.js`,
      { csrf: false },
    );
    assert.equal(previewScript.status, 200);
    const badPreview = await request(
      `/preview/${firstRequest.id}/invalid-token-12345678901234567890/index.html`,
      { csrf: false },
    );
    assert.equal(badPreview.status, 403);
    const traversal = await request(
      `/preview/${firstRequest.id}/${previewToken}/..%2Fcatalog.json`,
      { csrf: false },
    );
    assert.equal(traversal.status, 404);

    const rejected = await request(
      `/api/admin/requests/${firstRequest.id}/reject`,
      {
        cookie: admin.cookie,
        method: "POST",
        json: { reason: "Falta ajustar o título" },
      },
    );
    assert.equal(rejected.status, 200);
    assert.equal((await rejected.json()).request.status, "rejected");
    assert.equal(
      (await appStore.openRequestZip(firstRequest.id)) !== null,
      false,
    );

    const mine = await request("/api/apps", { cookie: dev.cookie });
    const mineData = await mine.json();
    assert.equal(mineData.canSubmit, true);
    assert.equal(mineData.apps.length, 0);
    assert.equal(
      mineData.requests.find((entry) => entry.id === firstRequest.id).reason,
      "Falta ajustar o título",
    );

    const retry = await request("/api/apps", {
      cookie: dev.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: packageZip("community-app", "1.0.0"),
    });
    assert.equal(retry.status, 202);
    const retryRequest = (await retry.json()).request;
    const changesBefore = changes.length;
    const approved = await request(
      `/api/admin/requests/${retryRequest.id}/approve`,
      {
        cookie: admin.cookie,
        method: "POST",
        json: { note: "Aprovado" },
      },
    );
    assert.equal(approved.status, 200);
    const approvedBody = await approved.json();
    assert.equal(approvedBody.action, "published");
    assert.equal(approvedBody.app.id, "community-app");
    assert.equal(approvedBody.app.scope, "community");
    assert.ok(changes.slice(changesBefore).some((event) => event.action === "published"));
    assert.equal(appStore.findPublic("community-app").version, "1.0.0");
  });

  it("keeps the published version on update until approved and replaces it afterwards", async () => {
    const dev = await login("dev");
    const admin = await login("admin");

    const updateUpload = await request("/api/apps/community-app/update", {
      cookie: dev.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: packageZip("community-app", "1.1.0", { name: "App Teste" }),
    });
    assert.equal(updateUpload.status, 202);
    const updateRequest = (await updateUpload.json()).request;
    assert.equal(updateRequest.kind, "update");
    assert.equal(appStore.findPublic("community-app").version, "1.0.0");

    const wrongId = await request("/api/apps/community-app/update", {
      cookie: dev.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: packageZip("other-app", "1.0.0"),
    });
    assert.equal(wrongId.status, 400);

    const approved = await request(
      `/api/admin/requests/${updateRequest.id}/approve`,
      { cookie: admin.cookie, method: "POST", json: {} },
    );
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).action, "updated");
    assert.equal(appStore.findPublic("community-app").version, "1.1.0");
  });

  it("disables immediately on a removal request, re-enables on rejection and removes on approval", async () => {
    const dev = await login("dev");
    const admin = await login("admin");

    const firstRemoval = await request("/api/apps/community-app/remove", {
      cookie: dev.cookie,
      method: "POST",
    });
    assert.equal(firstRemoval.status, 202);
    const firstRequest = (await firstRemoval.json()).request;
    assert.equal(firstRequest.kind, "remove");
    assert.equal(appStore.findPublic("community-app"), null);
    assert.ok(changes.some((event) => event.action === "disabled" && event.id === "community-app"));

    const rejected = await request(
      `/api/admin/requests/${firstRequest.id}/reject`,
      {
        cookie: admin.cookie,
        method: "POST",
        json: { reason: "Vamos manter" },
      },
    );
    assert.equal(rejected.status, 200);
    assert.equal((await rejected.json()).reactivated, true);
    assert.equal(appStore.findPublic("community-app").version, "1.1.0");
    assert.ok(changes.some((event) => event.action === "enabled" && event.id === "community-app"));

    const secondRemoval = await request("/api/apps/community-app/remove", {
      cookie: dev.cookie,
      method: "POST",
    });
    assert.equal(secondRemoval.status, 202);
    const secondRequest = (await secondRemoval.json()).request;
    assert.equal(appStore.findPublic("community-app"), null);

    const changesBefore = changes.length;
    const approved = await request(
      `/api/admin/requests/${secondRequest.id}/approve`,
      { cookie: admin.cookie, method: "POST", json: {} },
    );
    assert.equal(approved.status, 200);
    const body = await approved.json();
    assert.equal(body.action, "removed");
    assert.equal(body.removed, true);
    assert.equal(appStore.findPublic("community-app"), null);
    assert.ok(changes.slice(changesBefore).some((event) => event.action === "removed" && event.id === "community-app"));

    const history = appStore.allRequests();
    const removed = history.find((entry) => entry.id === secondRequest.id);
    assert.equal(removed.status, "approved");
    assert.equal(removed.appSnapshot.name, "App Teste");
    assert.equal(removed.appSnapshot.version, "1.1.0");
    assert.equal(await appStore.openRequestFile(secondRequest.id, "index.html"), null);
  });

  it("publishes admin submissions as server scope and keeps audit history", async () => {
    const admin = await login("admin");
    const upload = await request("/api/apps", {
      cookie: admin.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: packageZip("official-local-app", "1.0.0", { name: "App do Servidor" }),
    });
    assert.equal(upload.status, 202);
    const requestView = (await upload.json()).request;
    assert.equal(requestView.scope, "server");
    const approved = await request(
      `/api/admin/requests/${requestView.id}/approve`,
      { cookie: admin.cookie, method: "POST", json: {} },
    );
    assert.equal(approved.status, 200);
    const body = await approved.json();
    assert.equal(body.app.source, "server");
    assert.equal(body.app.scope, "server");
    assert.equal(appStore.findPublic("official-local-app").scope, "server");

    const auditResponse = await request("/api/admin/audit", {
      cookie: admin.cookie,
    });
    assert.equal(auditResponse.status, 200);
    const events = (await auditResponse.json()).events;
    assert.ok(events.some((event) => event.action === "developer_approved"));
    assert.ok(events.some((event) => event.action === "app_published"));
    assert.ok(events.some((event) => event.action === "app_removed"));

    const forbiddenAudit = await request("/api/admin/audit", {
      cookie: (await login("dev")).cookie,
    });
    assert.equal(forbiddenAudit.status, 403);
  });

  it("lets admins give/remove timeout and ban/unban a developer", async () => {
    const admin = await login("admin");
    const dev = await login("dev");

    const invalid = await request("/api/admin/developers/acc-dev/timeout", {
      cookie: admin.cookie,
      method: "POST",
      json: { hours: 0, reason: "Inválido" },
    });
    assert.equal(invalid.status, 400);

    const timedResponse = await request("/api/admin/developers/acc-dev/timeout", {
      cookie: admin.cookie,
      method: "POST",
      json: { hours: 2, reason: "Revisar envios" },
    });
    assert.equal(timedResponse.status, 200);
    const timed = (await timedResponse.json()).developer;
    assert.equal(timed.status, "approved");
    assert.equal(timed.effectiveStatus, "timeout");
    assert.equal(timed.timeoutActive, true);
    assert.equal(timed.canSubmit, false);
    assert.ok(timed.timeoutUntil > Date.now());
    assert.equal(timed.timeoutReason, "Revisar envios");

    const devSession = await (
      await request("/api/session", { cookie: dev.cookie })
    ).json();
    assert.equal(devSession.canSubmit, false);
    assert.equal(devSession.developer.effectiveStatus, "timeout");
    const blockedTimeout = await request("/api/apps", {
      cookie: dev.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: packageZip("blocked-timeout"),
    });
    assert.equal(blockedTimeout.status, 403);
    assert.equal((await blockedTimeout.json()).codigo, "developer-timeout");

    const removedTimeout = await request(
      "/api/admin/developers/acc-dev/untimeout",
      { cookie: admin.cookie, method: "POST", json: {} },
    );
    assert.equal(removedTimeout.status, 200);
    const active = (await removedTimeout.json()).developer;
    assert.equal(active.effectiveStatus, "approved");
    assert.equal(active.timeoutActive, false);
    assert.equal(active.canSubmit, true);
    assert.equal(
      (await (await request("/api/session", { cookie: dev.cookie })).json())
        .canSubmit,
      true,
    );

    const bannedResponse = await request("/api/admin/developers/acc-dev/ban", {
      cookie: admin.cookie,
      method: "POST",
      json: { reason: "Publicou app malicioso" },
    });
    assert.equal(bannedResponse.status, 200);
    const banned = (await bannedResponse.json()).developer;
    assert.equal(banned.status, "banned");
    assert.equal(banned.effectiveStatus, "banned");
    assert.equal(banned.banned, true);
    assert.equal(banned.canSubmit, false);
    assert.equal(banned.banReason, "Publicou app malicioso");

    const bannedSession = await (
      await request("/api/session", { cookie: dev.cookie })
    ).json();
    assert.equal(bannedSession.canSubmit, false);
    assert.equal(bannedSession.developer.effectiveStatus, "banned");
    const blockedBan = await request("/api/apps", {
      cookie: dev.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: packageZip("blocked-ban"),
    });
    assert.equal(blockedBan.status, 403);
    assert.equal((await blockedBan.json()).codigo, "developer-banned");

    const reapply = await request("/api/developer/request", {
      cookie: dev.cookie,
      method: "POST",
      json: {
        fullName: "Dev Um Completo",
        email: "dev@example.test",
        address: BR_ADDRESS,
      },
    });
    assert.equal(reapply.status, 403);
    assert.equal((await reapply.json()).codigo, "banned");

    const duplicate = await request("/api/admin/developers/acc-dev/ban", {
      cookie: admin.cookie,
      method: "POST",
      json: {},
    });
    assert.equal(duplicate.status, 409);

    const list = await (
      await request("/api/admin/developers", { cookie: admin.cookie })
    ).json();
    assert.equal(
      list.developers.find((item) => item.accountId === "acc-dev").effectiveStatus,
      "banned",
    );

    const unban = await request("/api/admin/developers/acc-dev/unban", {
      cookie: admin.cookie,
      method: "POST",
      json: {},
    });
    assert.equal(unban.status, 200);
    const restored = (await unban.json()).developer;
    assert.equal(restored.status, "approved");
    assert.equal(restored.effectiveStatus, "approved");
    assert.equal(restored.canSubmit, true);
    assert.equal(
      (await (await request("/api/session", { cookie: dev.cookie })).json())
        .canSubmit,
      true,
    );

    const auditEvents = (
      await (await request("/api/admin/audit", { cookie: admin.cookie })).json()
    ).events;
    const actions = new Set(auditEvents.map((event) => event.action));
    assert.ok(actions.has("developer_timed_out"));
    assert.ok(actions.has("developer_timeout_removed"));
    assert.ok(actions.has("developer_banned"));
    assert.ok(actions.has("developer_unbanned"));

    const forbidden = await request("/api/admin/developers/acc-dev/ban", {
      cookie: dev.cookie,
      method: "POST",
      json: {},
    });
    assert.equal(forbidden.status, 403);
  });

  it("lists all apps with scores and reports, and moderates suspensions", async () => {
    const admin = await login("admin");
    const dev = await login("dev");

    const forbidden = await request("/api/admin/apps", { cookie: dev.cookie });
    assert.equal(forbidden.status, 403);
    const forbiddenReports = await request("/api/admin/reports", {
      cookie: dev.cookie,
    });
    assert.equal(forbiddenReports.status, 403);

    await appStore.submitReview(
      "official-local-app",
      { id: "user-ana", name: "Ana", username: "ana" },
      { rating: 5, comment: "Muito bom" },
    );
    await appStore.submitReview(
      "official-local-app",
      { id: "user-bia", name: "Bia", username: "bia" },
      { rating: 3, comment: "Ok" },
    );
    const report = await appStore.reportApp(
      "official-local-app",
      { id: "user-ana", name: "Ana", username: "ana" },
      { reason: "Botão quebrado" },
    );
    const reportsBefore = await request("/api/admin/reports", {
      cookie: admin.cookie,
    });
    assert.equal(reportsBefore.status, 200);
    const flatBefore = (await reportsBefore.json()).reports;
    const appReportEntry = flatBefore.find((item) => item.id === report.report.id);
    assert.equal(appReportEntry.type, "app");
    assert.equal(appReportEntry.status, "open");
    assert.equal(appReportEntry.appId, "official-local-app");
    assert.equal(appReportEntry.reason, "Botão quebrado");

    const listResponse = await request("/api/admin/apps", {
      cookie: admin.cookie,
    });
    assert.equal(listResponse.status, 200);
    const apps = (await listResponse.json()).apps;
    assert.ok(apps.some((app) => app.id === "quiz" && app.source === "builtin"));
    const entry = apps.find((app) => app.id === "official-local-app");
    assert.ok(entry);
    assert.equal(entry.rating.average, 4);
    assert.equal(entry.rating.count, 2);
    assert.equal(entry.reviews.length, 2);
    assert.equal(entry.reports.length, 1);
    assert.equal(entry.reports[0].status, "open");

    const forbiddenReviewReport = await request(
      `/api/apps/official-local-app/reviews/${entry.reviews[0].id}/report`,
      {
        cookie: dev.cookie,
        method: "POST",
        json: { reason: "Sem permissão" },
      },
    );
    assert.equal(forbiddenReviewReport.status, 403);

    const resolved = await request(
      `/api/admin/apps/official-local-app/reports/${report.report.id}/resolve`,
      {
        cookie: admin.cookie,
        method: "POST",
        json: { status: "resolved" },
      },
    );
    assert.equal(resolved.status, 200);
    assert.equal((await resolved.json()).report.status, "resolved");
    const reportsAfter = (await (
      await request("/api/admin/reports", { cookie: admin.cookie })
    ).json()).reports;
    assert.equal(
      reportsAfter.find((item) => item.id === report.report.id).status,
      "resolved",
    );

    const missingReason = await request(
      "/api/admin/apps/official-local-app/suspend",
      {
        cookie: admin.cookie,
        method: "POST",
        json: { kind: "change_request", reason: "" },
      },
    );
    assert.equal(missingReason.status, 400);

    const changesBefore = changes.length;
    const suspended = await request(
      "/api/admin/apps/official-local-app/suspend",
      {
        cookie: admin.cookie,
        method: "POST",
        json: { kind: "change_request", reason: "Ajustar ícone" },
      },
    );
    assert.equal(suspended.status, 200);
    const suspendedBody = await suspended.json();
    assert.equal(suspendedBody.moderation.kind, "change_request");
    assert.equal(appStore.findPublic("official-local-app"), null);
    assert.ok(
      changes
        .slice(changesBefore)
        .some((event) => event.action === "suspended" && event.id === "official-local-app"),
    );

    const update = await request("/api/apps/official-local-app/update", {
      cookie: admin.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: packageZip("official-local-app", "1.1.0", { name: "App do Servidor" }),
    });
    assert.equal(update.status, 202);
    const updateRequest = (await update.json()).request;
    const approved = await request(
      `/api/admin/requests/${updateRequest.id}/approve`,
      { cookie: admin.cookie, method: "POST", json: { note: "Corrigido" } },
    );
    assert.equal(approved.status, 200);
    const approvedBody = await approved.json();
    assert.equal(approvedBody.reactivated, true);
    assert.equal(appStore.findPublic("official-local-app").version, "1.1.0");

    const permanent = await request(
      "/api/admin/apps/official-local-app/suspend",
      {
        cookie: admin.cookie,
        method: "POST",
        json: { kind: "permanent", reason: "Conteúdo malicioso" },
      },
    );
    assert.equal(permanent.status, 200);
    assert.equal(appStore.findPublic("official-local-app"), null);
    const blockedUpdate = await request(
      "/api/apps/official-local-app/update",
      {
        cookie: admin.cookie,
        method: "POST",
        headers: { "content-type": "application/zip" },
        body: packageZip("official-local-app", "1.2.0", { name: "App do Servidor" }),
      },
    );
    assert.equal(blockedUpdate.status, 403);

    const reactivated = await request(
      "/api/admin/apps/official-local-app/reactivate",
      { cookie: admin.cookie, method: "POST", json: {} },
    );
    assert.equal(reactivated.status, 200);
    assert.ok(appStore.findPublic("official-local-app"));

    // Built-in apps can be suspended/reactivated too.
    const quizSuspended = await request("/api/admin/apps/quiz/suspend", {
      cookie: admin.cookie,
      method: "POST",
      json: { kind: "permanent", reason: "Manutenção" },
    });
    assert.equal(quizSuspended.status, 200);
    assert.equal(appStore.isSuspended("quiz"), true);
    const quizReactivated = await request("/api/admin/apps/quiz/reactivate", {
      cookie: admin.cookie,
      method: "POST",
      json: {},
    });
    assert.equal(quizReactivated.status, 200);
    assert.equal(appStore.isSuspended("quiz"), false);

    const auditEvents = (
      await (await request("/api/admin/audit", { cookie: admin.cookie })).json()
    ).events.map((event) => event.action);
    assert.ok(auditEvents.includes("app_reviewed"));
    assert.ok(auditEvents.includes("app_reported"));
    assert.ok(auditEvents.includes("app_report_resolved"));
    assert.ok(auditEvents.includes("app_suspended"));
    assert.ok(auditEvents.includes("app_reactivated"));
  });

  it("lets the owning developer see reviews and report an evaluation", async () => {
    const admin = await login("admin");
    const dev = await login("dev");

    const upload = await request("/api/apps", {
      cookie: dev.cookie,
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: packageZip("dev-reviewed", "1.0.0", { name: "Dev Reviewed" }),
    });
    assert.equal(upload.status, 202);
    const requestView = (await upload.json()).request;
    const approved = await request(
      `/api/admin/requests/${requestView.id}/approve`,
      { cookie: admin.cookie, method: "POST", json: {} },
    );
    assert.equal(approved.status, 200);

    await appStore.submitReview(
      "dev-reviewed",
      { id: "user-ana", name: "Ana", username: "ana" },
      { rating: 4, comment: "Gostei" },
    );
    const mine = await request("/api/apps", { cookie: dev.cookie });
    const mineApps = (await mine.json()).apps;
    const owned = mineApps.find((app) => app.id === "dev-reviewed");
    assert.ok(owned);
    assert.equal(owned.rating.average, 4);
    assert.equal(owned.reviews.length, 1);
    assert.equal(owned.reviews[0].comment, "Gostei");
    assert.equal(owned.reviews[0].reported, false);
    const reviewId = owned.reviews[0].id;

    const reported = await request(
      `/api/apps/dev-reviewed/reviews/${reviewId}/report`,
      {
        cookie: dev.cookie,
        method: "POST",
        json: { reason: "Comentário ofensivo" },
      },
    );
    assert.equal(reported.status, 201);
    const reportBody = await reported.json();
    assert.equal(reportBody.report.status, "open");
    assert.equal(reportBody.report.reviewId, reviewId);

    const mineAfter = await request("/api/apps", { cookie: dev.cookie });
    const reportedOwned = (await mineAfter.json()).apps.find(
      (app) => app.id === "dev-reviewed",
    );
    assert.equal(reportedOwned.reviews[0].reported, true);

    const adminApps = await request("/api/admin/apps", {
      cookie: admin.cookie,
    });
    const adminEntry = (await adminApps.json()).apps.find(
      (app) => app.id === "dev-reviewed",
    );
    assert.equal(adminEntry.reviewReports.length, 1);
    assert.equal(adminEntry.reviewReports[0].reviewId, reviewId);
    const reports = await request("/api/admin/reports", {
      cookie: admin.cookie,
    });
    const reviewReport = (await reports.json()).reports.find(
      (item) =>
        item.type === "review" &&
        item.id === adminEntry.reviewReports[0].id &&
        item.appId === "dev-reviewed",
    );
    assert.ok(reviewReport);
    assert.equal(reviewReport.status, "open");
    assert.equal(reviewReport.review.comment, "Gostei");
    assert.equal(reviewReport.reporter.username, "dev");

    const hidden = await request(
      `/api/admin/apps/dev-reviewed/review-reports/${adminEntry.reviewReports[0].id}/resolve`,
      {
        cookie: admin.cookie,
        method: "POST",
        json: { status: "resolved", hideReview: true },
      },
    );
    assert.equal(hidden.status, 200);
    assert.equal((await hidden.json()).hidden, true);
    const reportsAfterHide = (await (
      await request("/api/admin/reports", { cookie: admin.cookie })
    ).json()).reports;
    const hiddenReport = reportsAfterHide.find(
      (item) =>
        item.type === "review" &&
        item.id === adminEntry.reviewReports[0].id,
    );
    assert.equal(hiddenReport.status, "resolved");
    assert.equal(hiddenReport.review.hidden, true);
    assert.equal(appStore.ratingSummary("dev-reviewed").count, 0);
    assert.equal(appStore.reviewsFor("dev-reviewed").reviews.length, 0);
    const mineHidden = await request("/api/apps", { cookie: dev.cookie });
    assert.equal(
      (await mineHidden.json()).apps.find((app) => app.id === "dev-reviewed")
        .reviews.length,
      0,
    );
  });

  it("reports the official Vértice login as unavailable when not wired", async () => {
    const response = await request("/api/central/start", {
      method: "POST",
      json: { lang: "pt" },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).codigo, "central-indisponivel");
  });

  it("serves the panel page", async () => {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /^text\/html/);
    const html = await page.text();
    assert.match(html, /Painel do desenvolvedor/);
    assert.match(html, /sandbox-frame/);
  });
});
