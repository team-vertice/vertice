// Default language of the instance. Each person's choice is up to them; this is
// only the value that is valid before any choice (or for guests).
export const CLIENT_LANGUAGES = ["pt", "en", "es"];

const SET = new Set(CLIENT_LANGUAGES);

/** Accepts `pt`, `pt-BR`, `en_US`, `es-419`; anything else becomes `null`. */
export function normalizeLanguage(value) {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return SET.has(raw) ? raw : null;
}

/**
 * Initial language of the instance; `VERTICE_IDIOMA` invalid or empty falls into `pt`.
 */
export function instanceLanguage(value = process.env.VERTICE_IDIOMA) {
  return normalizeLanguage(value) ?? "pt";
}
