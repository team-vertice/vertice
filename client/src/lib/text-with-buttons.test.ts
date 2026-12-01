import { describe, expect, it } from "vitest";
import type { ButtonAction } from "@/types/domain";
import { countTextButtons, textParts } from "./text-with-buttons";

const actions: Record<string, ButtonAction> = {
  a1: { action: "pedir", actionText: "Ask" },
  a2: { action: "fechar", actionText: "Close" },
};

describe("textParts", () => {
  it("only replaces keys that exist in actions", () => {
    expect(textParts("[a1] text [a2] end", actions)).toEqual([
      { type: "button", key: "a1", action: actions.a1, index: 0 },
      { type: "text", value: " text " },
      { type: "button", key: "a2", action: actions.a2, index: 1 },
      { type: "text", value: " end" },
    ]);
  });

  it("matches by key ignoring case and spaces", () => {
    const localActions = { "abrir musica": { action: "abrir", actionText: "Open" } };
    expect(textParts("[Abrir  Música] and [ABRIR MUSICA]", localActions)).toEqual([
      { type: "button", key: "abrir musica", action: localActions["abrir musica"], index: 0 },
      { type: "text", value: " and " },
      { type: "button", key: "abrir musica", action: localActions["abrir musica"], index: 1 },
    ]);
  });

  it("two buttons with the same action remain two buttons", () => {
    const localActions = {
      a1: { action: "tocar", actionText: "Play" },
      a2: { action: "tocar", actionText: "Play again" },
    };
    const parts = textParts("[a1] and [a2]", localActions);
    expect(parts.filter((part) => part.type === "button")).toHaveLength(2);
  });

  it("unknown key remains as text, with brackets", () => {
    expect(textParts("[a1] and [gone]", actions)).toEqual([
      { type: "button", key: "a1", action: actions.a1, index: 0 },
      { type: "text", value: " and " },
      { type: "text", value: "[gone]" },
    ]);
  });

  it("unbranded text is a single piece; empty returns empty", () => {
    expect(textParts("only text", actions)).toEqual([{ type: "text", value: "only text" }]);
    expect(textParts("", actions)).toEqual([]);
    expect(textParts(null, actions)).toEqual([]);
  });

  it("above the ceiling, the rest is text", () => {
    const many = { a: { action: "x1" }, b: { action: "x2" }, c: { action: "x3" }, d: { action: "x4" } };
    const parts = textParts("[a] [b] [c] [d]", many);
    expect(parts.filter((part) => part.type === "button")).toHaveLength(3);
    expect(parts.at(-1)).toEqual({ type: "text", value: "[d]" });
  });

  it("counts only the real buttons", () => {
    expect(countTextButtons("[a1] [a2]", actions)).toBe(2);
    expect(countTextButtons("[gone] text", actions)).toBe(0);
  });
});
