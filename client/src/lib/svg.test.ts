import { describe, expect, it } from "vitest";
import { svgSeguro } from "./svg";

describe("svgSeguro", () => {
  it("mantém o desenho de um svg simples", () => {
    const saida = svgSeguro('<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>');
    expect(saida).toContain("<path");
    expect(saida).toContain('d="M8 5v14l11-7z"');
  });

  it("remove script, evento e href para fora", () => {
    const saida = svgSeguro(
      '<svg onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><path d="M0 0h1" onclick="alert(4)"/></a></svg>',
    );
    expect(saida).not.toContain("script");
    expect(saida).not.toContain("onload");
    expect(saida).not.toContain("onclick");
    expect(saida).not.toContain("javascript:");
  });

  it("recusa o que não é svg, o gigante e o que não parseia", () => {
    expect(svgSeguro("<div>oi</div>")).toBe("");
    expect(svgSeguro(`<svg>${"x".repeat(3000)}</svg>`)).toBe("");
    expect(svgSeguro("<svg>")).toBe("");
    expect(svgSeguro(null)).toBe("");
  });

  it("svg sem nada desenhável devolve vazio", () => {
    expect(svgSeguro("<svg></svg>")).toBe("");
    expect(svgSeguro("<svg><script>alert(1)</script></svg>")).toBe("");
  });
});
