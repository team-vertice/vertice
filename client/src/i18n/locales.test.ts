import { describe, expect, it } from "vitest";
import pt from "@shared/i18n/locales/pt/common.json";
import en from "@shared/i18n/locales/en/common.json";
import es from "@shared/i18n/locales/es/common.json";

/**
 * List of leaf paths, to compare the structure of the three locales.
 */
function chaves(valor: unknown, prefixo = ""): string[] {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) {
    return [prefixo];
  }
  return Object.entries(valor as Record<string, unknown>).flatMap(
    ([chave, filho]) => chaves(filho, prefixo ? `${prefixo}.${chave}` : chave),
  );
}

describe("locales", () => {
  it("pt, en e es têm exatamente as mesmas chaves", () => {
    const referencia = chaves(pt).sort();
    expect(chaves(en).sort()).toEqual(referencia);
    expect(chaves(es).sort()).toEqual(referencia);
  });

  it("nenhuma tradução está vazia", () => {
    for (const [idioma, locale] of Object.entries({ pt, en, es })) {
      for (const caminho of chaves(locale)) {
        const valor = caminho
          .split(".")
          .reduce<unknown>(
            (atual, parte) =>
              (atual as Record<string, unknown> | undefined)?.[parte],
            locale,
          );
        expect(String(valor ?? "").trim(), `${idioma}:${caminho}`).not.toBe(
          "",
        );
      }
    }
  });
});
