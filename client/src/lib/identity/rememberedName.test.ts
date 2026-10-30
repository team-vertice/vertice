import { beforeEach, describe, expect, it } from "vitest";
import { esquecerNome, lembrarNome, nomeLembrado } from "./rememberedName";

describe("name remembered in cookie", () => {
  beforeEach(() => esquecerNome());

  it("no cookie, no name", () => {
    expect(nomeLembrado()).toBeNull();
  });

  it("save and return, with accent and space", () => {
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
