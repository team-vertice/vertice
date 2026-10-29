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
const camelizar = (key: string): string =>
  key.replace(/-([a-z])/g, (_, letra: string) => letra.toUpperCase());

const valorSeguro = (bruto: unknown): string | null => {
  const value = String(bruto ?? "").trim().slice(0, 60);
  if (!value || !VALOR.test(value)) return null;
  if (/url\s*\(|expression|javascript:|@import|[<>]/i.test(value)) return null;
  return value;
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
      const cut = pedaco.indexOf(":");
      if (cut < 1) continue;
      const key = camelizar(pedaco.slice(0, cut).trim());
      const value = valorSeguro(pedaco.slice(cut + 1));
      if (value && ehPermitido(key)) pares.push([key, value]);
    }
  } else if (bruto && typeof bruto === "object" && !Array.isArray(bruto)) {
    for (const [chave, cru] of Object.entries(bruto as Record<string, unknown>)) {
      if (!ehPermitido(chave)) continue;
      const value = valorSeguro(cru);
      if (value) pares.push([chave, value]);
    }
  }
  return pares.length ? (Object.fromEntries(pares) as CSSProperties) : undefined;
}

const ehPermitido = (key: string): boolean =>
  (ESTILOS_PERMITIDOS as readonly string[]).includes(key);
