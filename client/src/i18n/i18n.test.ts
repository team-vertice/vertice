import { describe, expect, it } from "vitest";
import { i18n, idiomaForcadoPelaUrl } from "./index";
import { normalizarIdioma } from "./languages";

describe("normalizarIdioma", () => {
  it("aceita o idioma e as variantes regionais", () => {
    expect(normalizarIdioma("pt-BR")).toBe("pt");
    expect(normalizarIdioma("en_US")).toBe("en");
    expect(normalizarIdioma("es-419")).toBe("es");
  });

  it("recusa idiomas que não têm locale", () => {
    expect(normalizarIdioma("fr")).toBeNull();
    expect(normalizarIdioma("")).toBeNull();
    expect(normalizarIdioma(null)).toBeNull();
  });
});

describe("i18n", () => {
  it("traduz o rótulo de idioma nos três locales", async () => {
    expect(i18n.t("language.label")).toBe("Idioma");
    await i18n.changeLanguage("en");
    expect(i18n.t("language.label")).toBe("Language");
    await i18n.changeLanguage("es");
    expect(i18n.t("language.label")).toBe("Idioma");
  });

  it("lê o idioma forçado pela URL e ignora um valor inválido", () => {
    window.history.replaceState({}, "", "/?lang=en");
    expect(idiomaForcadoPelaUrl()).toBe("en");
    window.history.replaceState({}, "", "/?lang=fr");
    expect(idiomaForcadoPelaUrl()).toBeNull();
    window.history.replaceState({}, "", "/");
  });

  it("mantém o atributo lang do documento em sincronia", async () => {
    await i18n.changeLanguage("en");
    expect(document.documentElement.lang).toBe("en-US");
    await i18n.changeLanguage("es");
    expect(document.documentElement.lang).toBe("es-ES");
    await i18n.changeLanguage("pt");
    expect(document.documentElement.lang).toBe("pt-BR");
  });
});
