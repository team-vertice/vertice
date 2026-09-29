import { describe, expect, it } from "vitest";
import { iniciais } from "./formato";

describe("iniciais do avatar", () => {
  it("usa a primeira letra de cada palavra", () => {
    expect(iniciais("maria clara")).toBe("MC");
  });

  it("para no máximo em duas letras", () => {
    expect(iniciais("ana beatriz costa")).toBe("AB");
  });

  it("um nome sem espaços rende uma letra só", () => {
    expect(iniciais("marianadossantosxy")).toBe("M");
  });

  it("não quebra com nome vazio", () => {
    expect(iniciais("")).toBe("");
  });
});
