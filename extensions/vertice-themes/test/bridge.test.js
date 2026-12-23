"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  BridgeClient,
  DEFAULT_SERVER_CANDIDATES,
  resolveServerUrl,
  probeServer,
} = require("../bridge");

test("default candidates target the Electron desktop bridge range", () => {
  assert.equal(DEFAULT_SERVER_CANDIDATES[0], "http://127.0.0.1:8096");
  assert.equal(DEFAULT_SERVER_CANDIDATES.at(-1), "http://127.0.0.1:8105");
  assert.equal(DEFAULT_SERVER_CANDIDATES.length, 10);
});

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function createFakeServer() {
  const events = [];
  let seq = 0;
  const waiters = new Set();
  const posted = [];

  const handler = async (url, init = {}) => {
    const parsed = new URL(url);
    const method = String(init.method ?? "GET").toUpperCase();
    if (parsed.pathname.endsWith("/events") && method === "POST") {
      const body = JSON.parse(String(init.body));
      posted.push(body);
      seq += 1;
      events.push({ seq, ...body });
      for (const waiter of [...waiters]) waiter();
      return jsonResponse({ ok: true, seq });
    }
    if (parsed.pathname.endsWith("/snapshot")) {
      return jsonResponse({ snapshot: { themeId: "theme-1", css: "" } });
    }
    if (parsed.pathname.endsWith("/events") && method === "GET") {
      const from = parsed.searchParams.get("from");
      const since = Number(parsed.searchParams.get("since")) || 0;
      const ready = () =>
        events.filter((event) => event.seq > since && event.from !== from);
      const immediate = ready();
      if (immediate.length)
        return jsonResponse({ events: immediate, cursor: seq, closed: false });
      return new Promise((resolve) => {
        const check = () => {
          const batch = ready();
          if (!batch.length) return;
          waiters.delete(check);
          resolve(jsonResponse({ events: batch, cursor: seq, closed: false }));
        };
        waiters.add(check);
        init.signal?.addEventListener("abort", () => {
          waiters.delete(check);
          resolve(jsonResponse({ events: [], cursor: seq, closed: true }));
        });
      });
    }
    if (parsed.pathname.endsWith("/close")) return jsonResponse({ ok: true });
    return jsonResponse({ error: "not found" }, 404);
  };
  return { fetchImpl: handler, posted, pushEvent: (event) => {
    seq += 1;
    events.push({ seq, ...event });
    for (const waiter of [...waiters]) waiter();
  } };
}

test("probeServer and resolveServerUrl pick the first working local server", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (String(url).startsWith("http://127.0.0.1:8081")) throw new Error("down");
    return jsonResponse({ ok: true, bridge: true });
  };
  assert.equal(await probeServer("http://127.0.0.1:8081", fetchImpl), false);
  assert.equal(await probeServer("http://localhost:8081", fetchImpl), true);
  const server = await resolveServerUrl({
    configured: "http://localhost:8081",
    remembered: "http://127.0.0.1:8081",
    candidates: [],
    fetchImpl,
  });
  assert.equal(server, "http://localhost:8081");
  assert.ok(calls.some((url) => url.includes("127.0.0.1:8081")));
});

test("BridgeClient snapshots, waits for events and correlates requests", async () => {
  const fake = createFakeServer();
  const client = new BridgeClient({
    server: "http://localhost:8081/",
    sessionId: "sess",
    token: "tok",
    fetchImpl: fake.fetchImpl,
    pollWaitMs: 10000,
  });
  const snapshot = await client.snapshot();
  assert.equal(snapshot.snapshot.themeId, "theme-1");
  client.start();
  const createdPromise = client.waitForEvent((event) => event.type === "created");
  fake.pushEvent({ from: "app", type: "created", themeId: "theme-1" });
  const created = await createdPromise;
  assert.equal(created.themeId, "theme-1");

  const requestPromise = client.request("stage", { css: ".a {}", images: [] });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const posted = fake.posted.find((event) => event.type === "stage");
  assert.ok(posted);
  assert.ok(posted.requestId);
  fake.pushEvent({
    from: "app",
    type: "stage:result",
    requestId: posted.requestId,
    ok: true,
    imageAssetIds: ["id-1"],
  });
  const result = await requestPromise;
  assert.equal(result.ok, true);
  assert.deepEqual(result.imageAssetIds, ["id-1"]);
  client.stop();
  assert.equal(client.stopped, true);
});
