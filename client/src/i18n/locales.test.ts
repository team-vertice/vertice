import { describe, expect, it } from "vitest";
import pt from "@shared/i18n/locales/pt/common.json";
import en from "@shared/i18n/locales/en/common.json";
import es from "@shared/i18n/locales/es/common.json";

/**
 * List of leaf paths, to compare the structure of the three locales.
 */
function chaves(value: unknown, prefixo = ""): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return [prefixo];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, filho]) => chaves(filho, prefixo ? `${prefixo}.${key}` : key),
  );
}

describe("locales", () => {
  it("pt, en and es have exactly the same keys", () => {
    const referencia = chaves(pt).sort();
    expect(chaves(en).sort()).toEqual(referencia);
    expect(chaves(es).sort()).toEqual(referencia);
  });

  it("no translation is empty", () => {
    for (const [language, locale] of Object.entries({ pt, en, es })) {
      for (const path of chaves(locale)) {
        const value = path
          .split(".")
          .reduce<unknown>(
            (atual, parte) =>
              (atual as Record<string, unknown> | undefined)?.[parte],
            locale,
          );
        expect(String(value ?? "").trim(), `${language}:${path}`).not.toBe(
          "",
        );
      }
    }
  });
});
