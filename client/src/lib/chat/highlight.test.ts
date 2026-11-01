import { describe, expect, it } from "vitest";
import { highlight, knownLanguage } from "./highlight";

describe("code block colors", () => {
  it("color js by nickname", () => {
    expect(highlight("function a() { return 1; }", "js")).toContain('class="hljs-keyword"');
  });

  it("code escapes: HTML inside the block does not become HTML", () => {
    const html = highlight('const x = "<img src=x onerror=alert(1)>";', "js");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("unknown language does not color", () => {
    expect(highlight("x", "brainfuck")).toBeNull();
    expect(knownLanguage(null)).toBe(false);
  });
});
