import { describe, expect, it } from "vitest";
import { svgSeguro } from "./svg";

describe("svgSeguro", () => {
  it("keeps the drawing of a simple svg", () => {
    const output = svgSeguro('<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>');
    expect(output).toContain("<path");
    expect(output).toContain('d="M8 5v14l11-7z"');
  });

  it("remove script, event and href out", () => {
    const output = svgSeguro(
      '<svg onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><path d="M0 0h1" onclick="alert(4)"/></a></svg>',
    );
    expect(output).not.toContain("script");
    expect(output).not.toContain("onload");
    expect(output).not.toContain("onclick");
    expect(output).not.toContain("javascript:");
  });

  it("reject what is not svg, the giant and what does not parseia", () => {
    expect(svgSeguro("<div>oi</div>")).toBe("");
    expect(svgSeguro(`<svg>${"x".repeat(3000)}</svg>`)).toBe("");
    expect(svgSeguro("<svg>")).toBe("");
    expect(svgSeguro(null)).toBe("");
  });

  it("svg with nothing drawable returns empty", () => {
    expect(svgSeguro("<svg></svg>")).toBe("");
    expect(svgSeguro("<svg><script>alert(1)</script></svg>")).toBe("");
  });
});
