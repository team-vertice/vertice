import { describe, expect, it } from "vitest";
import { direcaoDoPar } from "./pares";

describe("direcaoDoPar", () => {
  it("com pessoa, fala e ouve", () => {
    expect(direcaoDoPar(false)).toBe("sendrecv");
  });

  it("com bot, só recebe: o bot não ouve nem assiste ninguém", () => {
    expect(direcaoDoPar(true)).toBe("recvonly");
  });
});
