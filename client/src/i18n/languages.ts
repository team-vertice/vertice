export const IDIOMAS = ["pt", "en", "es"] as const;

export type Language = (typeof IDIOMAS)[number];

export const IDIOMA_PADRAO: Language = "pt";

/**
 * Autonyms: The language name does not change when the interface changes.
 */
export const NOMES_DOS_IDIOMAS: Record<Language, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};

/**
 * Locale BCP 47 used in dates, numbers and the attribute `lang`.
 */
export const LOCALES: Record<Language, string> = {
  pt: "pt-BR",
  en: "en-US",
  es: "es-ES",
};

/** Accepts `pt`, `pt-BR`, `en_US`, `es-419`; anything else becomes `null`. */
export function normalizeLanguage(value: unknown): Language | null {
  const bruto = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!bruto) return null;
  const base = bruto.split(/[-_]/)[0] ?? "";
  return (IDIOMAS as readonly string[]).includes(base)
    ? (base as Language)
    : null;
}
