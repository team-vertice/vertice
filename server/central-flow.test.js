import assert from "node:assert/strict";
import { test } from "node:test";
import { createCentralFlow } from "./central-flow.js";

test("starts a provider window with target, state and PKCE challenge", () => {
  const flow = createCentralFlow({ ttlMs: 1000, now: () => 100 });
  const started = flow.start({
    accountId: "account-1",
    centralUrl: "https://central.example/",
    serverId: "srv_ABCDEFGHIJ",
    serverOrigin: "https://community.example",
    serverName: "Comunidade",
    lang: "pt",
  });
  const url = new URL(started.url);
  assert.equal(url.origin, "https://central.example");
  assert.equal(url.pathname, "/central");
  assert.equal(url.searchParams.get("target"), "srv_ABCDEFGHIJ");
  assert.equal(url.searchParams.get("origin"), "https://community.example");
  assert.equal(url.searchParams.get("name"), "Comunidade");
  assert.equal(url.searchParams.get("state"), started.state);
  assert.equal(url.searchParams.get("challenge").length, 43);
  assert.equal(url.searchParams.get("lang"), "pt");
  assert.equal(url.searchParams.get("mode"), "link");
  assert.equal(flow.size(), 1);
});

test("take is single-use and keeps the verifier on the community server", () => {
  const flow = createCentralFlow({ now: () => 100 });
  const started = flow.start({
    accountId: null,
    centralUrl: "https://central.example",
    serverId: "srv_ABCDEFGHIJ",
    serverOrigin: "https://community.example",
    lang: "en",
  });
  assert.equal(new URL(started.url).searchParams.get("mode"), "login");
  const pending = flow.take(started.state);
  assert.equal(pending.accountId, null);
  assert.equal(pending.mode, "login");
  assert.equal(pending.lang, "en");
  assert.equal(pending.verifier.length, 43);
  assert.equal(flow.size(), 0);
  assert.equal(flow.take(started.state), null);
});

test("expired requests cannot be taken", () => {
  let clock = 100;
  const flow = createCentralFlow({ ttlMs: 1000, now: () => clock });
  const started = flow.start({
    centralUrl: "https://central.example",
    serverId: "srv_ABCDEFGHIJ",
    serverOrigin: "https://community.example",
  });
  clock += 1001;
  assert.equal(flow.take(started.state), null);
  assert.equal(flow.size(), 0);
});
