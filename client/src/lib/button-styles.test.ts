import { describe, expect, it } from "vitest";
import { safeStyles } from "./button-styles";

describe("safeStyles", () => {
  it("reads the CSS string that the bot sends", () => {
    expect(safeStyles("background:#1f2937;color:#c7f277;border-radius:999px")).toEqual({
      background: "#1f2937",
      color: "#c7f277",
      borderRadius: "999px",
    });
  });

  it("accepts objects and discards what does not make sense in a button", () => {
    expect(safeStyles({ color: "#fff", position: "fixed", zIndex: "9" })).toEqual({
      color: "#fff",
    });
  });

  it("blocks url(), expression and javascript:", () => {
    expect(safeStyles("background-image:url(x);color:#fff")).toEqual({ color: "#fff" });
    expect(safeStyles("color:expression(alert(1))")).toBeUndefined();
    expect(safeStyles({ background: "javascript:alert(1)" })).toBeUndefined();
    expect(safeStyles({ color: "<script>" })).toBeUndefined();
  });

  it("garbage returns undefined", () => {
    expect(safeStyles(null)).toBeUndefined();
    expect(safeStyles("")).toBeUndefined();
    expect(safeStyles(["color:#fff"])).toBeUndefined();
    expect(safeStyles("without a colon")).toBeUndefined();
  });
});
