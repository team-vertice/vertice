import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { optimizeIceServers } from "./ice-selection.js";

const cloudflare = [
  { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:443"] },
  {
    urls: [
      "turn:turn.cloudflare.com:3478?transport=udp",
      "turn:turn.cloudflare.com:3478?transport=tcp",
      "turns:turn.cloudflare.com:5349?transport=tcp",
      "turn:turn.cloudflare.com:443?transport=udp",
      "turn:turn.cloudflare.com:80?transport=tcp",
      "turns:turn.cloudflare.com:443?transport=tcp",
    ],
    username: "u",
    credential: "p",
  },
];

describe("ICE selection", () => {
  it("keeps the two useful TURN transports instead of all six", () => {
    const result = optimizeIceServers(cloudflare);
    assert.deepEqual(result[1].urls, [
      "turn:turn.cloudflare.com:3478?transport=udp",
      "turns:turn.cloudflare.com:443?transport=tcp",
    ]);
    assert.equal(result[1].username, "u");
    assert.equal(result[1].credential, "p");
  });

  it("keeps both STUN ports for fallback", () => {
    const result = optimizeIceServers(cloudflare);
    assert.deepEqual(result[0].urls, [
      "stun:stun.cloudflare.com:3478",
      "stun:stun.cloudflare.com:443",
    ]);
  });

  it("deduplicates and can be configured with more TURN URLs", () => {
    const result = optimizeIceServers(
      [{ urls: [...cloudflare[1].urls, cloudflare[1].urls[0]], username: "u", credential: "p" }],
      { maxTurn: 6 },
    );
    assert.equal(result[0].urls.length, 6);
  });
});
