import { describe, expect, it } from "vitest";
import { i18n, idiomaForcadoPelaUrl } from "./index";
import { normalizeLanguage } from "./languages";

describe("normalizeLanguage", () => {
  it("supports language and regional variants", () => {
    expect(normalizeLanguage("pt-BR")).toBe("pt");
    expect(normalizeLanguage("en_US")).toBe("en");
    expect(normalizeLanguage("es-419")).toBe("es");
  });

  it("refuses languages ​​that do not have locale", () => {
    expect(normalizeLanguage("fr")).toBeNull();
    expect(normalizeLanguage("")).toBeNull();
    expect(normalizeLanguage(null)).toBeNull();
  });
});

describe("i18n", () => {
  it("translates the language label in the three locales", async () => {
    expect(i18n.t("language.label")).toBe("Idioma");
    await i18n.changeLanguage("en");
    expect(i18n.t("language.label")).toBe("Language");
    await i18n.changeLanguage("es");
    expect(i18n.t("language.label")).toBe("Idioma");
  });

  it("reads the language forced by URL and ignores an invalid value", () => {
    window.history.replaceState({}, "", "/?lang=en");
    expect(idiomaForcadoPelaUrl()).toBe("en");
    window.history.replaceState({}, "", "/?lang=fr");
    expect(idiomaForcadoPelaUrl()).toBeNull();
    window.history.replaceState({}, "", "/");
  });

  it("keeps document lang attribute in sync", async () => {
    await i18n.changeLanguage("en");
    expect(document.documentElement.lang).toBe("en-US");
    expect(document.title).toBe("Vértice | Voice rooms");
    await i18n.changeLanguage("es");
    expect(document.documentElement.lang).toBe("es-ES");
    expect(document.title).toBe("Vértice | Salas de voz");
    await i18n.changeLanguage("pt");
    expect(document.documentElement.lang).toBe("pt-BR");
    expect(document.title).toBe("Vértice | Salas de voz");
  });
});
