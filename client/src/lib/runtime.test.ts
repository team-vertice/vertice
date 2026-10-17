import { describe, expect, it } from "vitest";
import { deveIgnorarSomProprio } from "./runtime";

describe("deveIgnorarSomProprio", () => {
  it("não aplica mix-minus quando o WASAPI já excluiu a árvore do app", () => {
    expect(
      deveIgnorarSomProprio({
        capturaExcluiProprio: true,
      }),
    ).toBe(false);
  });

  it("usa mix-minus apenas quando a captura ainda inclui o próprio app", () => {
    expect(
      deveIgnorarSomProprio({
        capturaExcluiProprio: false,
      }),
    ).toBe(true);
  });
});
