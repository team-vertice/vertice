// Default language of the instance. Each person's choice is up to them; this is
// only the value that is valid before any choice (or for guests).
export const IDIOMAS_DO_CLIENTE = ["pt", "en", "es"];

const CONJUNTO = new Set(IDIOMAS_DO_CLIENTE);

/** Aceita `pt`, `pt-BR`, `en_US`, `es-419`; o resto vira `null`. */
export function normalizarIdioma(value) {
  const bruto = String(value ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return CONJUNTO.has(bruto) ? bruto : null;
}

/**
 * Initial language of the instance; `VERTICE_IDIOMA` invalid or empty falls into `pt`.
 */
export function idiomaDaInstancia(valor = process.env.VERTICE_IDIOMA) {
  return normalizarIdioma(valor) ?? "pt";
}
