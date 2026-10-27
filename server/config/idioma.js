// Idioma padrão da instância. A escolha de cada pessoa fica na conta; este é
// só o valor que vale antes de qualquer escolha (ou para convidados).
export const IDIOMAS_DO_CLIENTE = ["pt", "en", "es"];

const CONJUNTO = new Set(IDIOMAS_DO_CLIENTE);

/** Aceita `pt`, `pt-BR`, `en_US`, `es-419`; o resto vira `null`. */
export function normalizarIdioma(valor) {
  const bruto = String(valor ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return CONJUNTO.has(bruto) ? bruto : null;
}

/** Idioma inicial da instância; `VERTICE_IDIOMA` inválido ou vazio cai em `pt`. */
export function idiomaDaInstancia(valor = process.env.VERTICE_IDIOMA) {
  return normalizarIdioma(valor) ?? "pt";
}
