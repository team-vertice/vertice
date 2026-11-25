import { enderecoHttpDoServidor } from "@/lib/signaling/client";

const ABSOLUTE = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;
const INLINE = /^(?:data|blob):/i;

export function isAbsoluteUrl(url: string): boolean {
  return ABSOLUTE.test(url) || INLINE.test(url);
}

/**
 * Server themes return relative media paths (`/themes/...`). The store can be
 * opened from another origin (Vite dev, another window), so resolve them
 * against the server that published the theme.
 */
export function absoluteThemeUrl(
  url: string,
  base: string = enderecoHttpDoServidor(),
): string {
  if (!url || isAbsoluteUrl(url)) return url;
  return `${base.replace(/\/$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
}
