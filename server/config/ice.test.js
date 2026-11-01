import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { cleanIceServers, getIceServers } from "./ice.js";

const original = { ...process.env };
afterEach(() => {
  for (const key of ["ICE_SERVERS_JSON", "TURN_URL", "TURN_USER", "TURN_PASSWORD"]) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe("ICE configuration", () => {
  it("drops TURN without credentials and keeps STUN", async () => {
    process.env.ICE_SERVERS_JSON = JSON.stringify([
      { urls: ["stun:stun.example.org:3478"] },
      { urls: ["turn:turn.example.org:3478"] },
      { urls: ["turn:turn.example.org:3478"], username: "u", credential: "p" },
    ]);
    delete process.env.TURN_URL;
    delete process.env.TURN_USER;
    delete process.env.TURN_PASSWORD;
    const list = await getIceServers();
    assert.equal(list.length, 2);
    assert.deepEqual(list[0].urls, ["stun:stun.example.org:3478"]);
    assert.equal(list[1].username, "u");
    assert.equal(list[1].credential, "p");
  });

  it("falls back to STUN when every TURN is incomplete", async () => {
    process.env.ICE_SERVERS_JSON = JSON.stringify([
      { urls: ["turn:turn.example.org:3478"], username: "u" },
    ]);
    const list = await getIceServers();
    assert.ok(list.some((server) =>
      [].concat(server.urls ?? []).some((url) => String(url).startsWith("stun:")),
    ));
    assert.equal(list.some((server) =>
      [].concat(server.urls ?? []).some((url) => String(url).startsWith("turn:")),
    ), false);
  });

  it("keeps a turned entry with both credentials", () => {
    const list = cleanIceServers([
      { urls: ["turn:turn.example.org:3478"], username: "u", credential: "p" },
    ]);
    assert.equal(list.length, 1);
    assert.equal(list[0].credential, "p");
  });
});
