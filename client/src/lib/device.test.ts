import { describe, expect, it } from "vitest";
import { isMobileDevice } from "./device";

describe("isMobileDevice", () => {
  it("recognizes phone and tablet from the most common user agents", () => {
    expect(
      isMobileDevice({ userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile" }),
    ).toBe(true);
    expect(
      isMobileDevice({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)" }),
    ).toBe(true);
    expect(
      isMobileDevice({
        userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X710)",
        maxTouchPoints: 5,
      }),
    ).toBe(true);
  });

  it("uses userAgentData when the browser provides it", () => {
    expect(
      isMobileDevice({ userAgent: "Mozilla/5.0 (Linux; X11)", userAgentData: { mobile: true } }),
    ).toBe(true);
    expect(
      isMobileDevice({ userAgent: "Mozilla/5.0 (Windows NT 10.0)", userAgentData: { mobile: false } }),
    ).toBe(false);
  });

  it("does not mistake a regular desktop for a phone", () => {
    expect(
      isMobileDevice({ userAgent: "Mozilla/5.0 (X11; Linux x86_64)" }),
    ).toBe(false);
    expect(
      isMobileDevice({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        maxTouchPoints: 0,
      }),
    ).toBe(false);
  });

  it("recognizes an iPad that presents itself as a Mac but has touch", () => {
    expect(
      isMobileDevice({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        maxTouchPoints: 5,
      }),
    ).toBe(true);
  });
});
