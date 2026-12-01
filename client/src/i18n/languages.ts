export const LANGUAGES = ["pt", "en", "es"] as const;

export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = "pt";

/**
 * Autonyms: The language name does not change when the interface changes.
 */
export const LANGUAGE_NAMES: Record<Language, string> = {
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
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!raw) return null;
  const base = raw.split(/[-_]/)[0] ?? "";
  return (LANGUAGES as readonly string[]).includes(base)
    ? (base as Language)
    : null;
}
