import { beforeEach, describe, expect, it } from "vitest";
import { forgetName, lembrarNome, nomeLembrado } from "./rememberedName";

describe("name remembered in cookie", () => {
  beforeEach(() => forgetName());

  it("no cookie, no name", () => {
    expect(nomeLembrado()).toBeNull();
  });

  it("save and return, with accent and space", () => {
    lembrarNome("joão silva");
    expect(nomeLembrado()).toBe("joão silva");
  });

  it("esquecer apaga", () => {
    lembrarNome("ana");
    forgetName();
    expect(nomeLembrado()).toBeNull();
  });

  it("ignora os outros cookies", () => {
    document.cookie = "outro=valor; path=/";
    lembrarNome("bia");
    expect(nomeLembrado()).toBe("bia");
  });
});
