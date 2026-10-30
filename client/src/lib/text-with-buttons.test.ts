import { describe, expect, it } from "vitest";
import type { ButtonAction } from "@/types/domain";
import { contarBotoesDoTexto, textParts } from "./text-with-buttons";

const actions: Record<string, ButtonAction> = {
  a1: { action: "pedir", actionText: "Pedir" },
  a2: { action: "fechar", actionText: "Fechar" },
};

describe("textParts", () => {
  it("only exchange keys that exist in actions", () => {
    expect(textParts("[a1] texto [a2] fim", actions)).toEqual([
      { tipo: "botao", chave: "a1", acao: actions.a1, indice: 0 },
      { tipo: "texto", valor: " texto " },
      { tipo: "botao", chave: "a2", acao: actions.a2, indice: 1 },
      { tipo: "texto", valor: " fim" },
    ]);
  });

  it("house by key without caring about cash and space", () => {
    const acoes = { "abrir musica": { action: "abrir", actionText: "Abrir" } };
    expect(textParts("[Abrir  Música] e [ABRIR MUSICA]", acoes)).toEqual([
      { tipo: "botao", chave: "abrir musica", acao: acoes["abrir musica"], indice: 0 },
      { tipo: "texto", valor: " e " },
      { tipo: "botao", chave: "abrir musica", acao: acoes["abrir musica"], indice: 1 },
    ]);
  });

  it("two buttons with the same action remain two buttons", () => {
    const acoes = {
      a1: { action: "tocar", actionText: "Tocar" },
      a2: { action: "tocar", actionText: "Tocar de novo" },
    };
    const partes = textParts("[a1] e [a2]", acoes);
    expect(partes.filter((parte) => parte.tipo === "botao")).toHaveLength(2);
  });

  it("unknown key remains as text, with brackets", () => {
    expect(textParts("[a1] e [sumiu]", actions)).toEqual([
      { tipo: "botao", chave: "a1", acao: actions.a1, indice: 0 },
      { tipo: "texto", valor: " e " },
      { tipo: "texto", valor: "[sumiu]" },
    ]);
  });

  it("unbranded text is a single piece; empty returns empty", () => {
    expect(textParts("só texto", actions)).toEqual([{ tipo: "texto", valor: "só texto" }]);
    expect(textParts("", actions)).toEqual([]);
    expect(textParts(null, actions)).toEqual([]);
  });

  it("above the ceiling, the rest is text", () => {
    const muitas = { a: { action: "x1" }, b: { action: "x2" }, c: { action: "x3" }, d: { action: "x4" } };
    const partes = textParts("[a] [b] [c] [d]", muitas);
    expect(partes.filter((parte) => parte.tipo === "botao")).toHaveLength(3);
    expect(partes.at(-1)).toEqual({ tipo: "texto", valor: "[d]" });
  });

  it("account only the real buttons", () => {
    expect(contarBotoesDoTexto("[a1] [a2]", actions)).toBe(2);
    expect(contarBotoesDoTexto("[sumiu] texto", actions)).toBe(0);
  });
});
