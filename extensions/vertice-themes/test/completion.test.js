"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createCompletionProvider } = require("../completion");

class CompletionItem {
  constructor(label, kind) {
    this.label = label;
    this.kind = kind;
  }
}
class SnippetString {
  constructor(value) {
    this.value = value;
  }
}
class Range {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}
const vscode = {
  CompletionItem,
  SnippetString,
  Range,
  CompletionItemKind: {
    Class: 5,
    Variable: 6,
    Function: 2,
    Snippet: 15,
    Value: 12,
    File: 17,
    Property: 10,
  },
};

function documentWith(text) {
  return {
    uri: { fsPath: "/home/user/VerticeThemes/tema/styles.vertice-theme" },
    getText: () => text,
    offsetAt: (position) => position.offset,
    positionAt: (offset) => ({ offset }),
  };
}

function complete(text, offset = text.length, state = null) {
  const provider = createCompletionProvider(vscode, {
    getStateForDocument: () => state,
  });
  return provider.provideCompletionItems(
    documentWith(text),
    { offset },
    {},
    {},
  );
}

const themeState = {
  index: {
    images: [
      { index: 0, name: "fundo.png", mime: "image/png", size: 2048 },
      { index: 1, name: "textura.webp", mime: "image/webp", size: 4096 },
    ],
  },
};

test("completes Vértice classes after dot and at selector start", () => {
  const afterDot = complete(".si");
  const sidebar = afterDot.find((item) => item.label === ".sidebar");
  assert.ok(sidebar);
  assert.equal(sidebar.insertText, "sidebar");
  assert.equal(sidebar.filterText, "sidebar");
  assert.equal(sidebar.range.start.offset, 1);

  const atStart = complete("si");
  const classItem = atStart.find((item) => item.label === ".sidebar");
  assert.ok(classItem);
  assert.equal(classItem.insertText, ".sidebar");
  assert.equal(classItem.range.start.offset, 0);

  const combined = complete(".app-shell .si");
  assert.ok(combined.some((item) => item.label === ".sidebar"));

  const insideValue = complete(".app-shell { color: si");
  assert.equal(insideValue.length, 0);
});

test("completes custom properties inside var() and typing var", () => {
  const withClosing = complete("color: var(--li)", "color: var(--li)".length - 1);
  const lime = withClosing.find((item) => item.label === "--lime");
  assert.ok(lime);
  assert.equal(lime.insertText, "--lime");
  assert.equal(lime.range.start.offset, "color: var(--li".length - 4);
  assert.ok(lime.documentation.length > 0);

  const open = complete("color: var(--li");
  const limeOpen = open.find((item) => item.label === "--lime");
  assert.equal(limeOpen.insertText, "--lime)");

  const emptyParen = complete("color: var()", "color: var()".length - 1);
  const fromParen = emptyParen.find((item) => item.label === "--theme-bg-image");
  assert.ok(fromParen);
  assert.equal(fromParen.insertText, "--theme-bg-image");

  const typedVar = complete("color: var");
  const varItem = typedVar.find((item) => item.label === "var(--lime)");
  assert.ok(varItem);
  assert.equal(varItem.insertText, "var(--lime)");
});

test("completes indexed images in url() with current theme assets", () => {
  const withClose = complete(".a { background: url()", ".a { background: url()".length - 1, themeState);
  const first = withClose.find((item) => item.label === "[0] fundo.png");
  assert.ok(first);
  assert.equal(first.insertText, "[0]");
  assert.match(first.documentation, /url\(\[0\]\)/);

  const withoutClose = complete(".a { background: url(", ".a { background: url(".length, themeState);
  const second = withoutClose.find((item) => item.label === "[1] textura.webp");
  assert.equal(second.insertText, "[1])");

  const bracket = complete(".a { background: url([", ".a { background: url([".length, themeState);
  const bracketFirst = bracket.find((item) => item.label === "[0] fundo.png");
  assert.equal(bracketFirst.insertText, "0])");

  const bracketClosed = complete(
    ".a { background: url([)",
    ".a { background: url([".length,
    themeState,
  );
  // Text "url([)" means the next character is ")" (not "]"), so it still
  // produces the bracket plus closing paren when missing.
  assert.equal(bracketClosed.length, 2);

  const noImages = complete(".a { background: url(", ".a { background: url(".length, { index: { images: [] } });
  assert.equal(noImages.length, 0);

  const genericUrl = complete(".a { background: url", ".a { background: url".length, themeState);
  const item = genericUrl.find((candidate) => candidate.label.includes("fundo.png"));
  assert.ok(item);
  assert.equal(item.insertText, "url([0])");
});

test("completes @keyframes snippets and animation names", () => {
  const at = complete("@");
  const keyframes = at.find((item) => item.label === "@keyframes vt-theme-…");
  assert.ok(keyframes);
  assert.ok(keyframes.insertText instanceof SnippetString);
  assert.match(keyframes.insertText.value, /@keyframes vt-theme-/);
  assert.ok(at.some((item) => item.label === "@media (prefers-reduced-motion: reduce)"));
  assert.ok(at.some((item) => item.label === "@supports"));

  const animation = complete("animation: ");
  assert.ok(animation.some((item) => item.label === "vt-theme-…"));
  assert.ok(animation.some((item) => item.label === "vertice-theme-fade"));

  const keyframeName = complete("@keyframes vt");
  assert.ok(keyframeName.some((item) => item.label === "vt-theme-…"));
});

test("does not suggest inside comments", () => {
  assert.equal(complete("/* .si").length, 0);
  assert.equal(complete("/* comentario */ .si").some((item) => item.label === ".sidebar"), true);
});
