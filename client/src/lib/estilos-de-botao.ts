import type { CSSProperties } from "react";

/**
 * CSS que um bot pode aplicar no próprio botão. A lista é curta de propósito:
 * é estilo de botão, não de página — nada de `position`, `z-index` ou o que
 * pudesse cobrir a interface.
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

/** `border-radius` (CSS) e `borderRadius` (objeto) são a mesma chave. */
const camelizar = (chave: string): string =>
  chave.replace(/-([a-z])/g, (_, letra: string) => letra.toUpperCase());

const valorSeguro = (bruto: unknown): string | null => {
  const valor = String(bruto ?? "").trim().slice(0, 60);
  if (!valor || !VALOR.test(valor)) return null;
  if (/url\s*\(|expression|javascript:|@import|[<>]/i.test(valor)) return null;
  return valor;
};

/**
 * Estilos do botão, filtrados: aceita objeto (`{ color: "#fff" }`) ou a string
 * que o bot manda (`"color:#fff;border-radius:999px"`). O que não passa na
 * allowlist simplesmente não entra — nunca chega ao DOM.
 *
 * @param bruto O que veio no `styles` do botão.
 * @returns Objeto pronto para o `style` do React, ou `undefined`.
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
