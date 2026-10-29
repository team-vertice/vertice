import { describe, expect, it } from "vitest";
import type { AcaoDeBotao } from "@/types/domain";
import { contarBotoesDoTexto, partesDoTexto } from "./text-with-buttons";

const actions: Record<string, AcaoDeBotao> = {
  a1: { action: "pedir", actionText: "Pedir" },
  a2: { action: "fechar", actionText: "Fechar" },
};

describe("partesDoTexto", () => {
  it("troca só as chaves que existem em actions", () => {
    expect(partesDoTexto("[a1] texto [a2] fim", actions)).toEqual([
      { tipo: "botao", chave: "a1", acao: actions.a1, indice: 0 },
      { tipo: "texto", valor: " texto " },
      { tipo: "botao", chave: "a2", acao: actions.a2, indice: 1 },
      { tipo: "texto", valor: " fim" },
    ]);
  });

  it("casa a chave sem ligar para caixa e espaço", () => {
    const acoes = { "abrir musica": { action: "abrir", actionText: "Abrir" } };
    expect(partesDoTexto("[Abrir  Música] e [ABRIR MUSICA]", acoes)).toEqual([
      { tipo: "botao", chave: "abrir musica", acao: acoes["abrir musica"], indice: 0 },
      { tipo: "texto", valor: " e " },
      { tipo: "botao", chave: "abrir musica", acao: acoes["abrir musica"], indice: 1 },
    ]);
  });

  it("dois botões com a mesma ação continuam dois botões", () => {
    const acoes = {
      a1: { action: "tocar", actionText: "Tocar" },
      a2: { action: "tocar", actionText: "Tocar de novo" },
    };
    const partes = partesDoTexto("[a1] e [a2]", acoes);
    expect(partes.filter((parte) => parte.tipo === "botao")).toHaveLength(2);
  });

  it("chave desconhecida fica como texto, com os colchetes", () => {
    expect(partesDoTexto("[a1] e [sumiu]", actions)).toEqual([
      { tipo: "botao", chave: "a1", acao: actions.a1, indice: 0 },
      { tipo: "texto", valor: " e " },
      { tipo: "texto", valor: "[sumiu]" },
    ]);
  });

  it("texto sem marca é um pedaço só; vazio devolve vazio", () => {
    expect(partesDoTexto("só texto", actions)).toEqual([{ tipo: "texto", valor: "só texto" }]);
    expect(partesDoTexto("", actions)).toEqual([]);
    expect(partesDoTexto(null, actions)).toEqual([]);
  });

  it("acima do teto, o resto fica texto", () => {
    const muitas = { a: { action: "x1" }, b: { action: "x2" }, c: { action: "x3" }, d: { action: "x4" } };
    const partes = partesDoTexto("[a] [b] [c] [d]", muitas);
    expect(partes.filter((parte) => parte.tipo === "botao")).toHaveLength(3);
    expect(partes.at(-1)).toEqual({ tipo: "texto", valor: "[d]" });
  });

  it("conta só os botões de verdade", () => {
    expect(contarBotoesDoTexto("[a1] [a2]", actions)).toBe(2);
    expect(contarBotoesDoTexto("[sumiu] texto", actions)).toBe(0);
  });
});
