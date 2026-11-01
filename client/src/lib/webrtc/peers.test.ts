import { describe, expect, it } from "vitest";
import { peerDirection } from "./peers";

describe("peerDirection", () => {
  it("with a person, speak and listen", () => {
    expect(peerDirection(false)).toBe("sendrecv");
  });

  it("with a bot, you only receive: the bot does not listen to or assist anyone", () => {
    expect(peerDirection(true)).toBe("recvonly");
  });
});
