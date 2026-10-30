import { describe, expect, it } from "vitest";
import { deveIgnorarSomProprio } from "./runtime";

describe("deveIgnorarSomProprio", () => {
  it("does not apply mix-minus when WASAPI has already deleted the app tree", () => {
    expect(
      deveIgnorarSomProprio({
        capturaExcluiProprio: true,
      }),
    ).toBe(false);
  });

  it("uses mix-minus only when the capture still includes the app itself", () => {
    expect(
      deveIgnorarSomProprio({
        capturaExcluiProprio: false,
      }),
    ).toBe(true);
  });
});
