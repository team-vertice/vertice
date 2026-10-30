import { describe, expect, it } from "vitest";
import { direcaoDoPar } from "./peers";

describe("direcaoDoPar", () => {
  it("with a person, speak and listen", () => {
    expect(direcaoDoPar(false)).toBe("sendrecv");
  });

  it("with a bot, you only receive: the bot does not listen to or assist anyone", () => {
    expect(direcaoDoPar(true)).toBe("recvonly");
  });
});
