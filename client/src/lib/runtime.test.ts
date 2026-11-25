import { describe, expect, it } from "vitest";
import { shouldIgnoreOwnSound } from "./runtime";

describe("shouldIgnoreOwnSound", () => {
  it("does not apply mix-minus when WASAPI has already deleted the app tree", () => {
    expect(
      shouldIgnoreOwnSound({
        captureExcludesSelf: true,
      }),
    ).toBe(false);
  });

  it("uses mix-minus only when the capture still includes the app itself", () => {
    expect(
      shouldIgnoreOwnSound({
        captureExcludesSelf: false,
      }),
    ).toBe(true);
  });
});
