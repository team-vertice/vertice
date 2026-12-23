import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  createEditorBridge,
  startEditorBridgeServer,
} from "./editor-bridge.js";

let bridge;
let listener;
let base;

before(async () => {
  bridge = createEditorBridge();
  listener = await startEditorBridgeServer(bridge, { port: 0 });
  base = listener.url;
});

after(async () => {
  bridge.closeAll();
  await listener.close();
});

describe("editor bridge", () => {
  it("exposes health and only serves loopback editor routes", async () => {
    const health = await fetch(`${base}/api/editor/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true, bridge: true });

    const missing = await fetch(`${base}/api/editor/nope`);
    assert.equal(missing.status, 404);
  });

  it("creates an app session, validates token and returns the snapshot", async () => {
    const snapshot = {
      themeId: "theme-1",
      name: "Tema",
      css: ".sidebar { color: red; }",
      images: [],
      sounds: [],
    };
    const created = await fetch(`${base}/api/editor/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initiator: "app", themeId: "theme-1", snapshot }),
    });
    assert.equal(created.status, 201);
    const { session } = await created.json();
    assert.ok(session.id);
    assert.ok(session.token);
    assert.equal(session.initiator, "app");

    const forbidden = await fetch(`${base}/api/editor/sessions/${session.id}/snapshot`);
    assert.equal(forbidden.status, 403);

    const got = await fetch(
      `${base}/api/editor/sessions/${session.id}/snapshot?token=${session.token}`,
    );
    assert.equal(got.status, 200);
    const body = await got.json();
    assert.deepEqual(body.snapshot, snapshot);
    assert.equal(body.session.themeId, "theme-1");
  });

  it("relays events in both directions with long polling and updates created snapshots", async () => {
    const created = await fetch(`${base}/api/editor/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initiator: "app", themeId: "theme-2" }),
    });
    const { session } = await created.json();
    const auth = { "Content-Type": "application/json" };

    const draft = await fetch(
      `${base}/api/editor/sessions/${session.id}/events?token=${session.token}`,
      {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ from: "extension", type: "draft", css: ".x {}" }),
      },
    );
    assert.equal(draft.status, 200);
    assert.equal((await draft.json()).seq, 1);

    const appEvents = await (
      await fetch(
        `${base}/api/editor/sessions/${session.id}/events?token=${session.token}&from=app&since=0&wait=0`,
      )
    ).json();
    assert.equal(appEvents.events.length, 1);
    assert.equal(appEvents.events[0].type, "draft");
    assert.equal(appEvents.events[0].css, ".x {}");

    const extensionEvents = await (
      await fetch(
        `${base}/api/editor/sessions/${session.id}/events?token=${session.token}&from=extension&since=0&wait=0`,
      )
    ).json();
    assert.equal(extensionEvents.events.length, 0);

    // Long poll waits until the app posts its commit result.
    const poll = fetch(
      `${base}/api/editor/sessions/${session.id}/events?token=${session.token}&from=extension&since=1&wait=3000`,
    ).then((response) => response.json());
    await new Promise((resolve) => setTimeout(resolve, 40));
    await fetch(
      `${base}/api/editor/sessions/${session.id}/events?token=${session.token}`,
      {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          from: "app",
          type: "commit:result",
          ok: true,
          assetIds: [1],
        }),
      },
    );
    const polled = await poll;
    assert.equal(polled.events.length, 1);
    assert.equal(polled.events[0].type, "commit:result");
    assert.deepEqual(polled.events[0].assetIds, [1]);
    assert.ok(polled.cursor >= 2);

    // A created event stores the snapshot for GET /snapshot.
    const createdSnapshot = { themeId: "theme-new", css: ".y {}" };
    await fetch(
      `${base}/api/editor/sessions/${session.id}/events?token=${session.token}`,
      {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          from: "app",
          type: "created",
          themeId: "theme-new",
          snapshot: createdSnapshot,
        }),
      },
    );
    const snapshot = await (
      await fetch(
        `${base}/api/editor/sessions/${session.id}/snapshot?token=${session.token}`,
      )
    ).json();
    assert.deepEqual(snapshot.snapshot, createdSnapshot);
    assert.equal(snapshot.session.themeId, "theme-new");
  });

  it("keeps the long-poll pending request open until a session arrives", async () => {
    const created = await fetch(`${base}/api/editor/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        initiator: "extension",
        request: { kind: "new", name: "Long poll" },
      }),
    });
    assert.equal(created.status, 201);
    const { session } = await created.json();
    // Consume the pending session so the next request waits.
    const pending = await fetch(`${base}/api/editor/pending`).then((r) =>
      r.json(),
    );
    const listed = pending.sessions.find((item) => item.id === session.id);
    assert.ok(listed);
    const attach = await fetch(
      `${base}/api/editor/sessions/${session.id}/attach?token=${session.token}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "app" }),
      },
    );
    assert.equal(attach.status, 200);

    const started = Date.now();
    const waiting = fetch(`${base}/api/editor/pending?wait=3000`).then((r) =>
      r.json(),
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
    const second = await fetch(`${base}/api/editor/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        initiator: "extension",
        request: { kind: "list" },
      }),
    });
    const body = await (await second.json()).session;
    const response = await waiting;
    assert.ok(Date.now() - started >= 50);
    assert.ok(response.sessions.some((item) => item.id === body.id));
  });

  it("lists extension-initiated sessions for the app and attaches once", async () => {
    const created = await fetch(`${base}/api/editor/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        initiator: "extension",
        request: { kind: "new", name: "Criado pela extensão" },
      }),
    });
    const { session } = await created.json();
    const pending = await (await fetch(`${base}/api/editor/pending`)).json();
    const listed = pending.sessions.find((item) => item.id === session.id);
    assert.ok(listed);
    assert.deepEqual(listed.request, {
      kind: "new",
      name: "Criado pela extensão",
    });

    const attach = (body) =>
      fetch(
        `${base}/api/editor/sessions/${session.id}/attach?token=${session.token}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
    const first = await attach({ role: "app" });
    assert.equal(first.status, 200);
    assert.equal((await first.json()).attached, true);
    const second = await attach({ role: "app" });
    assert.equal(second.status, 409);
    const pendingAfter = await (await fetch(`${base}/api/editor/pending`)).json();
    assert.ok(!pendingAfter.sessions.some((item) => item.id === session.id));

    const closed = await fetch(
      `${base}/api/editor/sessions/${session.id}/close?token=${session.token}`,
      { method: "POST" },
    );
    assert.equal(closed.status, 200);
    const late = await fetch(
      `${base}/api/editor/sessions/${session.id}/events?token=${session.token}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: "app", type: "draft" }),
      },
    );
    assert.equal(late.status, 410);
  });

  it("answers CORS preflight only for local origins", async () => {
    const ok = await fetch(`${base}/api/editor/sessions`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
      },
    });
    assert.equal(ok.status, 204);
    assert.equal(ok.headers.get("access-control-allow-origin"), "http://localhost:5173");
    const denied = await fetch(`${base}/api/editor/sessions`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil.example",
        "Access-Control-Request-Method": "POST",
      },
    });
    assert.equal(denied.status, 403);
  });
});
