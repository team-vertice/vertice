import type { CSSProperties } from "react";

/**
 * CSS that a bot can apply to the button itself. The list is purposely short:
 * it's button style, not page style — no `role`, `z-index` or whatever
 * could cover the interface.
 */
export const ESTILOS_PERMITIDOS = [
  "background",
  "backgroundColor",
  "color",
  "border",
  "borderColor",
  "borderRadius",
  "fontSize",
  "fontWeight",
  "padding",
  "gap",
  "minWidth",
  "opacity",
] as const;

const VALOR = /^[#a-zA-Z0-9 .,%()\-_/]+$/;

/**
 * `border-radius` (CSS) and `borderRadius` (object) are the same key.
 */
const camelizar = (chave: string): string =>
  chave.replace(/-([a-z])/g, (_, letra: string) => letra.toUpperCase());

const valorSeguro = (bruto: unknown): string | null => {
  const valor = String(bruto ?? "").trim().slice(0, 60);
  if (!valor || !VALOR.test(valor)) return null;
  if (/url\s*\(|expression|javascript:|@import|[<>]/i.test(valor)) return null;
  return valor;
};

/**
 * Button styles, filtered: accepts object (`{ color: "#fff" }`) or string
 * that the bot sends (`"color:#fff;border-radius:999px"`). What doesn't happen in
 * allowlist simply doesn't go in — it never gets to DOM.
 *
 * @param gross What came in the `styles` of the button.
 * @returns Object ready for React's `style`, or `undefined`.
 */
export function estilosSeguros(bruto: unknown): CSSProperties | undefined {
  const pares: [string, string][] = [];
  if (typeof bruto === "string") {
    for (const pedaco of bruto.slice(0, 240).split(";")) {
      const corte = pedaco.indexOf(":");
      if (corte < 1) continue;
      const chave = camelizar(pedaco.slice(0, corte).trim());
      const valor = valorSeguro(pedaco.slice(corte + 1));
      if (valor && ehPermitido(chave)) pares.push([chave, valor]);
    }
  } else if (bruto && typeof bruto === "object" && !Array.isArray(bruto)) {
    for (const [chave, cru] of Object.entries(bruto as Record<string, unknown>)) {
      if (!ehPermitido(chave)) continue;
      const valor = valorSeguro(cru);
      if (valor) pares.push([chave, valor]);
    }
  }
  return pares.length ? (Object.fromEntries(pares) as CSSProperties) : undefined;
}

const ehPermitido = (chave: string): boolean =>
  (ESTILOS_PERMITIDOS as readonly string[]).includes(chave);
