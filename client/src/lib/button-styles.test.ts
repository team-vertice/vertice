import { describe, expect, it } from "vitest";
import { estilosSeguros } from "./button-styles";

describe("estilosSeguros", () => {
  it("reads the CSS string that the bot sends", () => {
    expect(estilosSeguros("background:#1f2937;color:#c7f277;border-radius:999px")).toEqual({
      background: "#1f2937",
      color: "#c7f277",
      borderRadius: "999px",
    });
  });

  it("accepts objects and discards what doesn't make sense in a button", () => {
    expect(estilosSeguros({ color: "#fff", position: "fixed", zIndex: "9" })).toEqual({
      color: "#fff",
    });
  });

  it("barra url(), expression e javascript:", () => {
    expect(estilosSeguros("background-image:url(x);color:#fff")).toEqual({ color: "#fff" });
    expect(estilosSeguros("color:expression(alert(1))")).toBeUndefined();
    expect(estilosSeguros({ background: "javascript:alert(1)" })).toBeUndefined();
    expect(estilosSeguros({ color: "<script>" })).toBeUndefined();
  });

  it("lixo devolve undefined", () => {
    expect(estilosSeguros(null)).toBeUndefined();
    expect(estilosSeguros("")).toBeUndefined();
    expect(estilosSeguros(["color:#fff"])).toBeUndefined();
    expect(estilosSeguros("sem dois pontos")).toBeUndefined();
  });
});
