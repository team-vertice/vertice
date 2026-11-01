// Mentions: the section around the cursor, who matches it, the text that comes out
// after the choice and the green highlighting of what has already been written. Everything pure.
import { describe, expect, it } from "vitest";
import type { ChannelPerson } from "@/types/signaling-internal";
import {
  aplicarMencao,
  filtrarMencoes,
  mencaoEmCurso,
  realcarMencoes,
} from "./mentions";

const PEOPLE: ChannelPerson[] = [
  { usuario: "marina", exibicao: "Marina Costa", online: true },
  { usuario: "joao", exibicao: "João", online: false },
  { usuario: "zeca", online: true },
];

describe("ongoing mention", () => {
  it("finds the part typed after @", () => {
    expect(mencaoEmCurso("oi @ma", 6)).toEqual({ inicio: 3, termo: "ma" });
    expect(mencaoEmCurso("@", 1)).toEqual({ inicio: 0, termo: "" });
  });

  it("do not confuse email or words with mention", () => {
    expect(mencaoEmCurso("email@ana.com", 13)).toBeNull();
    expect(mencaoEmCurso("oi @marina costa", 15)).toBeNull();
  });

  it("look at the cursor, not the end of the text", () => {
    expect(mencaoEmCurso("oi @marina", 4)).toEqual({ inicio: 3, termo: "" });
    expect(mencaoEmCurso("sem arroba", 10)).toBeNull();
  });
});

describe("who can be mentioned", () => {
  it("whoever is online comes first", () => {
    expect(filtrarMencoes(PEOPLE, "").map((item) => item.nome)).toEqual([
      "Marina Costa",
      "zeca",
      "João",
    ]);
  });

  it("search for nickname and login, without accent and without box", () => {
    expect(filtrarMencoes(PEOPLE, "joao").map((item) => item.handle)).toEqual([
      "joao",
    ]);
    expect(filtrarMencoes(PEOPLE, "zec").map((item) => item.handle)).toEqual([
      "zeca",
    ]);
    expect(filtrarMencoes(PEOPLE, "marina").map((item) => item.nome)).toEqual([
      "Marina Costa",
    ]);
  });

  it("nothing matches, nothing appears", () => {
    expect(filtrarMencoes(PEOPLE, "xyz")).toEqual([]);
  });
});

describe("apply the mention", () => {
  it("uses @login, even when the display name is different", () => {
    const mencao = mencaoEmCurso("oi @ma", 6);
    expect(mencao).not.toBeNull();
    const resultado = aplicarMencao("oi @ma", mencao!, 6, "marina");
    expect(resultado).toEqual({ texto: "oi @marina ", caret: 11 });
  });

  it("does not duplicate the space that already existed", () => {
    const resultado = aplicarMencao("oi @ma tudo", mencaoEmCurso("oi @ma tudo", 6)!, 6, "ana");
    expect(resultado.texto).toBe("oi @ana tudo");
  });

  it("the end of the passage is the next space, not the cursor", () => {
    const resultado = aplicarMencao("@jo da silva", mencaoEmCurso("@jo da silva", 3)!, 3, "joao");
    expect(resultado.texto).toBe("@joao da silva");
  });
});

describe("highlighting mentions", () => {
  it("separates common text from existing mentions", () => {
    expect(realcarMencoes("oi @marina, tudo bem?", ["marina"])).toEqual([
      { texto: "oi ", mencao: null },
      { texto: "@marina", mencao: "outro" },
      { texto: ", tudo bem?", mencao: null },
    ]);
  });

  it("a mention of me is marked as mine", () => {
    expect(realcarMencoes("@zeca olha isso", ["marina", "zeca"], "zeca")).toEqual([
      { texto: "@zeca", mencao: "minha" },
      { texto: " olha isso", mencao: null },
    ]);
  });

  it("email is not mentioned", () => {
    expect(realcarMencoes("email@marina.com", ["marina"])).toEqual([
      { texto: "email@marina.com", mencao: null },
    ]);
  });

  it("doesn't cut a name in half or miss the box", () => {
    // "@marinas" is not "@marina" followed by "s".
    expect(realcarMencoes("@marinas", ["marina"])).toEqual([
      { texto: "@marinas", mencao: null },
    ]);
    expect(realcarMencoes("@Marina!", ["marina"])).toEqual([
      { texto: "@Marina", mencao: "outro" },
      { texto: "!", mencao: null },
    ]);
  });

  it("without a list of names, the text goes through in full", () => {
    expect(realcarMencoes("oi @marina", [])).toEqual([
      { texto: "oi @marina", mencao: null },
    ]);
  });
});
