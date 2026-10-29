import { beforeEach, describe, expect, it } from "vitest";
import { esquecerNome, lembrarNome, nomeLembrado } from "./rememberedName";

describe("nome lembrado no cookie", () => {
  beforeEach(() => esquecerNome());

  it("sem cookie, não há nome", () => {
    expect(nomeLembrado()).toBeNull();
  });

  it("guarda e devolve, com acento e espaço", () => {
    lembrarNome("joão silva");
    expect(nomeLembrado()).toBe("joão silva");
  });

  it("esquecer apaga", () => {
    lembrarNome("ana");
    esquecerNome();
    expect(nomeLembrado()).toBeNull();
  });

  it("ignora os outros cookies", () => {
    document.cookie = "outro=valor; path=/";
    lembrarNome("bia");
    expect(nomeLembrado()).toBe("bia");
  });
});
