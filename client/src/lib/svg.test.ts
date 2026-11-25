import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "./svg";

describe("sanitizeSvg", () => {
  it("keeps the drawing of a simple svg", () => {
    const output = sanitizeSvg('<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>');
    expect(output).toContain("<path");
    expect(output).toContain('d="M8 5v14l11-7z"');
  });

  it("removes scripts, events and external hrefs", () => {
    const output = sanitizeSvg(
      '<svg onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><path d="M0 0h1" onclick="alert(4)"/></a></svg>',
    );
    expect(output).not.toContain("script");
    expect(output).not.toContain("onload");
    expect(output).not.toContain("onclick");
    expect(output).not.toContain("javascript:");
  });

  it("rejects what is not svg, oversized content and what does not parse", () => {
    expect(sanitizeSvg("<div>hi</div>")).toBe("");
    expect(sanitizeSvg(`<svg>${"x".repeat(3000)}</svg>`)).toBe("");
    expect(sanitizeSvg("<svg>")).toBe("");
    expect(sanitizeSvg(null)).toBe("");
  });

  it("svg with nothing drawable returns empty", () => {
    expect(sanitizeSvg("<svg></svg>")).toBe("");
    expect(sanitizeSvg("<svg><script>alert(1)</script></svg>")).toBe("");
  });
});
