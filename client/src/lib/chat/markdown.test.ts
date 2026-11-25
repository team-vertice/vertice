import { describe, expect, it } from "vitest";
import { openCodeBlock, parse, linksOutsideCode } from "./markdown";

describe("code blocks", () => {
  it("```js … ``` becomes a block with language", () => {
    expect(parse("look:\n```js\nfunction a() {\n  return 1;\n}\n```\nend")).toEqual([
      { type: "paragraph", content: [{ type: "text", value: "look:" }] },
      { type: "code", language: "js", code: "function a() {\n  return 1;\n}" },
      { type: "paragraph", content: [{ type: "text", value: "end" }] },
    ]);
  });

  it("without language, and on the same line", () => {
    expect(parse("```x = 1```")).toEqual([{ type: "code", language: null, code: "x = 1" }]);
  });

  it("nothing is interpreted within the code — neither link nor bold", () => {
    const [block] = parse("```\n**no** https://x.org\n```");
    expect(block).toEqual({ type: "code", language: null, code: "**no** https://x.org" });
  });

  it("unclosed block remains as text", () => {
    expect(parse("```js\nno end")[0]?.type).toBe("paragraph");
  });
});

describe("in the middle of the text", () => {
  it("code, bold, italics and strikethrough", () => {
    expect(parse("use `npm i` **now** and *now*, ~~no~~ _later_")).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", value: "use " },
          { type: "code", value: "npm i" },
          { type: "text", value: " " },
          { type: "bold", children: [{ type: "text", value: "now" }] },
          { type: "text", value: " and " },
          { type: "italic", children: [{ type: "text", value: "now" }] },
          { type: "text", value: ", " },
          { type: "strikethrough", children: [{ type: "text", value: "no" }] },
          { type: "text", value: " " },
          { type: "italic", children: [{ type: "text", value: "later" }] },
        ],
      },
    ]);
  });

  it("nests and finds links inside", () => {
    const [p] = parse("**see https://x.org**");
    expect(p).toEqual({
      type: "paragraph",
      content: [{ type: "bold", children: [{ type: "text", value: "see " }, { type: "link", url: "https://x.org" }] }],
    });
  });

  it("underlining in the middle of the word is not italicized (variable_name)", () => {
    expect(parse("a variable_name here")).toEqual([
      { type: "paragraph", content: [{ type: "text", value: "a variable_name here" }] },
    ]);
  });

  it("> becomes a quote", () => {
    expect(parse("> she said\nanswer")).toEqual([
      { type: "quote", content: [{ type: "text", value: "she said" }] },
      { type: "paragraph", content: [{ type: "text", value: "answer" }] },
    ]);
  });
});

describe("composer and preview support", () => {
  it("does it know if there is an open ```", () => {
    expect(openCodeBlock("```js\nfunction")).toBe(true);
    expect(openCodeBlock("```js\nx\n```")).toBe(false);
  });

  it("links from within the code do not count towards embed", () => {
    expect(linksOutsideCode(parse("https://a.org\n```\nhttps://b.org\n```"))).toEqual(["https://a.org"]);
  });
});
