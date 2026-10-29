import { describe, expect, it } from "vitest";
import { colorir, linguagemConhecida } from "./highlight";

describe("cores dos blocos de código", () => {
  it("colore js pelo apelido", () => {
    expect(colorir("function a() { return 1; }", "js")).toContain('class="hljs-keyword"');
  });

  it("escapa o código: HTML dentro do bloco não vira HTML", () => {
    const html = colorir('const x = "<img src=x onerror=alert(1)>";', "js");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("linguagem desconhecida não colore", () => {
    expect(colorir("x", "brainfuck")).toBeNull();
    expect(linguagemConhecida(null)).toBe(false);
  });
});
