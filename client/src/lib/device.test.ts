import { describe, expect, it } from "vitest";
import { dispositivoMovel } from "./device";

describe("dispositivoMovel", () => {
  it("reconhece telefone e tablet pelos user agents mais comuns", () => {
    expect(
      dispositivoMovel({ userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile" }),
    ).toBe(true);
    expect(
      dispositivoMovel({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)" }),
    ).toBe(true);
    expect(
      dispositivoMovel({
        userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X710)",
        maxTouchPoints: 5,
      }),
    ).toBe(true);
  });

  it("usa userAgentData quando o navegador informa", () => {
    expect(
      dispositivoMovel({ userAgent: "Mozilla/5.0 (Linux; X11)", userAgentData: { mobile: true } }),
    ).toBe(true);
    expect(
      dispositivoMovel({ userAgent: "Mozilla/5.0 (Windows NT 10.0)", userAgentData: { mobile: false } }),
    ).toBe(false);
  });

  it("não confunde um desktop comum com celular", () => {
    expect(
      dispositivoMovel({ userAgent: "Mozilla/5.0 (X11; Linux x86_64)" }),
    ).toBe(false);
    expect(
      dispositivoMovel({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        maxTouchPoints: 0,
      }),
    ).toBe(false);
  });

  it("reconhece iPad que se apresenta como Mac, mas tem toque", () => {
    expect(
      dispositivoMovel({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        maxTouchPoints: 5,
      }),
    ).toBe(true);
  });
});
