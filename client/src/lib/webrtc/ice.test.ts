import { describe, expect, it } from "vitest";
import { usableIceServers } from "./ice";

describe("usable ICE servers", () => {
  it("drops TURN without username or credential instead of breaking the peer", () => {
    const servers = usableIceServers([
      { urls: ["stun:stun.example.org:3478"] },
      { urls: ["turn:turn.example.org:3478"], username: "user" },
      { urls: ["turns:turn.example.org:5349"], credential: "secret" },
      {
        urls: ["turn:turn.example.org:3478"],
        username: "user",
        credential: "secret",
      },
    ]);

    expect(servers).toHaveLength(2);
    expect(servers[0]?.urls).toEqual(["stun:stun.example.org:3478"]);
    expect(servers[1]).toMatchObject({
      urls: ["turn:turn.example.org:3478"],
      username: "user",
      credential: "secret",
    });
  });

  it("keeps a STUN fallback when the list is empty or only invalid", () => {
    expect(usableIceServers([])).toEqual([
      { urls: ["stun:stun.l.google.com:19302"] },
    ]);
    expect(usableIceServers([{ urls: ["turn:turn.example.org"] }])).toEqual([
      { urls: ["stun:stun.l.google.com:19302"] },
    ]);
  });
});
