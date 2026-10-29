export const IDIOMAS = ["pt", "en", "es"] as const;

export type Idioma = (typeof IDIOMAS)[number];

export const IDIOMA_PADRAO: Idioma = "pt";

/**
 * Autonyms: The language name does not change when the interface changes.
 */
export const NOMES_DOS_IDIOMAS: Record<Idioma, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};

/**
 * Locale BCP 47 used in dates, numbers and the attribute `lang`.
 */
export const LOCALES: Record<Idioma, string> = {
  pt: "pt-BR",
  en: "en-US",
  es: "es-ES",
};

/** Aceita `pt`, `pt-BR`, `en_US`, `es-419`; qualquer outra coisa vira `null`. */
export function normalizarIdioma(value: unknown): Idioma | null {
  const bruto = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!bruto) return null;
  const base = bruto.split(/[-_]/)[0] ?? "";
  return (IDIOMAS as readonly string[]).includes(base)
    ? (base as Idioma)
    : null;
}
