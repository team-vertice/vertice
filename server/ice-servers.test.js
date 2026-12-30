import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getIceServers } from "./server.js";

const KEYS = [
  "ICE_SERVERS_JSON",
  "TURN_URL",
  "TURN_USER",
  "TURN_PASSWORD",
  "CLOUDFLARE_TURN_KEY_ID",
  "CLOUDFLARE_TURN_API_TOKEN",
];
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe("ICE server precedence", () => {
  it("prefers the configured coturn over Cloudflare when TURN_URL is set", async () => {
    process.env.TURN_URL = "turn:203.0.113.10:3478,turns:203.0.113.10:5349";
    process.env.TURN_USER = "vertice";
    process.env.TURN_PASSWORD = "segredo";
    process.env.CLOUDFLARE_TURN_KEY_ID = "key";
    process.env.CLOUDFLARE_TURN_API_TOKEN = "token";
    delete process.env.ICE_SERVERS_JSON;
    const originalFetch = globalThis.fetch;
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("Cloudflare must not be called when coturn is configured");
    };
    try {
      const servers = await getIceServers();
      const turn = servers.find((server) =>
        [].concat(server.urls).some((url) => url.startsWith("turn:")),
      );
      assert.ok(turn, "coturn entry is present");
      assert.deepEqual(turn.urls, [
        "turn:203.0.113.10:3478",
        "turns:203.0.113.10:5349",
      ]);
      assert.equal(turn.username, "vertice");
      assert.equal(turn.credential, "segredo");
      assert.equal(fetched, false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("keeps ICE_SERVERS_JSON as the highest-precedence explicit list", async () => {
    process.env.TURN_URL = "turn:203.0.113.10:3478";
    process.env.TURN_USER = "vertice";
    process.env.TURN_PASSWORD = "segredo";
    process.env.ICE_SERVERS_JSON = JSON.stringify([
      {
        urls: ["turn:198.51.100.20:3478"],
        username: "json-user",
        credential: "json-pass",
      },
    ]);
    const servers = await getIceServers();
    assert.deepEqual(servers, [
      {
        urls: ["turn:198.51.100.20:3478"],
        username: "json-user",
        credential: "json-pass",
      },
    ]);
  });
});
