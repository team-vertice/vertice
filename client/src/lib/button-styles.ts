import type { CSSProperties } from "react";

/**
 * CSS that a bot can apply to the button itself. The list is purposely short:
 * it is button style, not page style — no `role`, `z-index` or anything that
 * could cover the interface.
 */
export const ALLOWED_STYLES = [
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

const VALUE = /^[#a-zA-Z0-9 .,%()\-_/]+$/;

/**
 * `border-radius` (CSS) and `borderRadius` (object) are the same key.
 */
const camelize = (key: string): string =>
  key.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

const safeValue = (raw: unknown): string | null => {
  const value = String(raw ?? "").trim().slice(0, 60);
  if (!value || !VALUE.test(value)) return null;
  if (/url\s*\(|expression|javascript:|@import|[<>]/i.test(value)) return null;
  return value;
};

/**
 * Button styles, filtered: accepts an object (`{ color: "#fff" }`) or the
 * string that the bot sends (`"color:#fff;border-radius:999px"`). What is not
 * in the allowlist simply does not go in — it never reaches the DOM.
 *
 * @param raw What came in the button `styles`.
 * @returns Object ready for React's `style`, or `undefined`.
 */
export function safeStyles(raw: unknown): CSSProperties | undefined {
  const pairs: [string, string][] = [];
  if (typeof raw === "string") {
    for (const piece of raw.slice(0, 240).split(";")) {
      const colon = piece.indexOf(":");
      if (colon < 1) continue;
      const key = camelize(piece.slice(0, colon).trim());
      const value = safeValue(piece.slice(colon + 1));
      if (value && isAllowed(key)) pairs.push([key, value]);
    }
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [key, rawValue] of Object.entries(raw as Record<string, unknown>)) {
      if (!isAllowed(key)) continue;
      const value = safeValue(rawValue);
      if (value) pairs.push([key, value]);
    }
  }
  return pairs.length ? (Object.fromEntries(pairs) as CSSProperties) : undefined;
}

const isAllowed = (key: string): boolean =>
  (ALLOWED_STYLES as readonly string[]).includes(key);
