// Mentions: the section around the cursor, who matches it, the text that comes out
// after the choice and the green highlighting of what has already been written. Everything pure.
import { describe, expect, it } from "vitest";
import type { PessoaDoCanal } from "@/types/signaling";
import {
  aplicarMencao,
  filtrarMencoes,
  mencaoEmCurso,
  realcarMencoes,
} from "./mentions";

const PESSOAS: PessoaDoCanal[] = [
  { usuario: "marina", exibicao: "Marina Costa", online: true },
  { usuario: "joao", exibicao: "João", online: false },
  { usuario: "zeca", online: true },
];

describe("menção em curso", () => {
  it("acha o trecho digitado depois do @", () => {
    expect(mencaoEmCurso("oi @ma", 6)).toEqual({ inicio: 3, termo: "ma" });
    expect(mencaoEmCurso("@", 1)).toEqual({ inicio: 0, termo: "" });
  });

  it("não confunde e-mail nem palavra com menção", () => {
    expect(mencaoEmCurso("email@ana.com", 13)).toBeNull();
    expect(mencaoEmCurso("oi @marina costa", 15)).toBeNull();
  });

  it("olha para o cursor, não para o fim do texto", () => {
    expect(mencaoEmCurso("oi @marina", 4)).toEqual({ inicio: 3, termo: "" });
    expect(mencaoEmCurso("sem arroba", 10)).toBeNull();
  });
});

describe("quem pode ser mencionado", () => {
  it("quem está online vem primeiro", () => {
    expect(filtrarMencoes(PESSOAS, "").map((item) => item.nome)).toEqual([
      "Marina Costa",
      "zeca",
      "João",
    ]);
  });

  it("procura pelo nick e pelo login, sem acento e sem caixa", () => {
    expect(filtrarMencoes(PESSOAS, "joao").map((item) => item.handle)).toEqual([
      "joao",
    ]);
    expect(filtrarMencoes(PESSOAS, "zec").map((item) => item.handle)).toEqual([
      "zeca",
    ]);
    expect(filtrarMencoes(PESSOAS, "marina").map((item) => item.nome)).toEqual([
      "Marina Costa",
    ]);
  });

  it("nada casa, nada aparece", () => {
    expect(filtrarMencoes(PESSOAS, "xyz")).toEqual([]);
  });
});

describe("aplicar a menção", () => {
  it("usa o @login, mesmo quando o nome de exibição é outro", () => {
    const mencao = mencaoEmCurso("oi @ma", 6);
    expect(mencao).not.toBeNull();
    const resultado = aplicarMencao("oi @ma", mencao!, 6, "marina");
    expect(resultado).toEqual({ texto: "oi @marina ", caret: 11 });
  });

  it("não duplica o espaço que já existia", () => {
    const resultado = aplicarMencao("oi @ma tudo", mencaoEmCurso("oi @ma tudo", 6)!, 6, "ana");
    expect(resultado.texto).toBe("oi @ana tudo");
  });

  it("o fim do trecho é o próximo espaço, não o cursor", () => {
    const resultado = aplicarMencao("@jo da silva", mencaoEmCurso("@jo da silva", 3)!, 3, "joao");
    expect(resultado.texto).toBe("@joao da silva");
  });
});

describe("realce das menções", () => {
  it("separa o texto comum das menções que existem", () => {
    expect(realcarMencoes("oi @marina, tudo bem?", ["marina"])).toEqual([
      { texto: "oi ", mencao: null },
      { texto: "@marina", mencao: "outro" },
      { texto: ", tudo bem?", mencao: null },
    ]);
  });

  it("a menção a mim é marcada como minha", () => {
    expect(realcarMencoes("@zeca olha isso", ["marina", "zeca"], "zeca")).toEqual([
      { texto: "@zeca", mencao: "minha" },
      { texto: " olha isso", mencao: null },
    ]);
  });

  it("e-mail não é menção", () => {
    expect(realcarMencoes("email@marina.com", ["marina"])).toEqual([
      { texto: "email@marina.com", mencao: null },
    ]);
  });

  it("não corta um nome pela metade nem erra a caixa", () => {
    // "@marinas" is not "@marina" followed by "s".
    expect(realcarMencoes("@marinas", ["marina"])).toEqual([
      { texto: "@marinas", mencao: null },
    ]);
    expect(realcarMencoes("@Marina!", ["marina"])).toEqual([
      { texto: "@Marina", mencao: "outro" },
      { texto: "!", mencao: null },
    ]);
  });

  it("sem lista de nomes, o texto passa inteiro", () => {
    expect(realcarMencoes("oi @marina", [])).toEqual([
      { texto: "oi @marina", mencao: null },
    ]);
  });
});
