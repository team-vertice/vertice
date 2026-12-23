import type { AdvancedTheme } from "@/types/theme";
import { scopedThemeCss } from "./advanced";

type Profile = NonNullable<AdvancedTheme["profile"]>;
type Colorway = NonNullable<AdvancedTheme["colorway"]>;

interface CssPiece {
  selectors: string[];
  style: string;
  media: string[];
  href: string;
}

const cache = new Map<string, Promise<string | undefined>>();

function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < list.length; index += 1) {
    const char = list[index];
    if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (char === "," && depth === 0) {
      parts.push(list.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function leadingCompound(selector: string): string {
  let depth = 0;
  for (let index = 0; index < selector.length; index += 1) {
    const char = selector[index];
    if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (depth === 0 && /[\s>+~]/.test(char!))
      return selector.slice(0, index).trim();
  }
  return selector.trim();
}

function stripProfilePrefix(selector: string): string | null {
  const lead = leadingCompound(selector);
  if (!/^html(?:\[|$|:|\s)/i.test(lead)) return null;
  const rest = selector
    .slice(lead.length)
    .replace(/^\s*[>+~]?\s*/, "")
    .trim();
  return rest || ".app-shell";
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  )
    return trimmed.slice(1, -1);
  return trimmed;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk)
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  return btoa(binary);
}

async function assetDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  const mime =
    (blob.type || "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (!/^image\/(?:png|webp|jpeg)$/.test(mime))
    throw new Error(`Unsupported profile asset: ${mime || "unknown"}`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${mime};base64,${toBase64(bytes)}`;
}

function cleanCssStyleText(input: string): string {
  const out: string[] = [];
  let start = 0;
  let depth = 0;
  let quote = "";
  const push = (end: number) => {
    const part = input.slice(start, end);
    const colon = part.indexOf(":");
    if (colon <= 0) return;
    const property = part.slice(0, colon).trim();
    const value = part.slice(colon + 1).trim();
    if (!property || (!value && !property.startsWith("--"))) return;
    out.push(part.trim());
  };
  for (let index = 0; index < input.length; index += 1) {
    const ch = input[index];
    if (quote) {
      if (ch === "\\") index += 1;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(") {
      depth += 1;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (ch === ";" && depth === 0) {
      push(index);
      start = index + 1;
    }
  }
  push(input.length);
  return out.length ? `${out.join("; ")};` : "";
}

async function buildProfileCss(
  profile: Profile,
  colorway?: Colorway,
): Promise<string | undefined> {
  if (typeof document === "undefined" || typeof CSSStyleSheet === "undefined")
    return undefined;
  if (typeof CSSStyleRule === "undefined" || !document.styleSheets.length)
    return undefined;

  const detector = document.implementation.createHTMLDocument("");
  const root = detector.documentElement;
  root.setAttribute("data-theme-profile", profile);
  if (colorway) root.setAttribute("data-theme-colorway", colorway);

  const selectorsFor = (selectorText: string): string[] =>
    splitSelectors(selectorText)
      .filter((selector) => {
        const lead = leadingCompound(selector);
        if (!/^html/i.test(lead)) return false;
        try {
          return root.matches(lead);
        } catch {
          return false;
        }
      })
      .map(stripProfilePrefix)
      .filter((selector): selector is string => Boolean(selector));

  const pieces: CssPiece[] = [];
  const assets = new Set<string>();

  const collectUrls = (style: string, href: string) => {
    for (const match of style.matchAll(/url\(([^)]+)\)/g)) {
      const raw = unquote(match[1] ?? "");
      if (!raw || raw.startsWith("data:")) continue;
      try {
        assets.add(new URL(raw, href).href);
      } catch {
        /* keep the browser to reject broken URLs later */
      }
    }
  };

  const walk = (
    rules: CSSRuleList,
    href: string,
    media: string[],
  ): void => {
    for (const rule of Array.from(rules)) {
      if (typeof CSSStyleRule !== "undefined" && rule instanceof CSSStyleRule) {
        const selectors = selectorsFor(rule.selectorText);
        if (!selectors.length) continue;
        const style = cleanCssStyleText(rule.style.cssText);
        if (!style) continue;
        collectUrls(style, href);
        pieces.push({ selectors, style, media, href });
      } else if (
        typeof CSSMediaRule !== "undefined" &&
        rule instanceof CSSMediaRule
      ) {
        walk(rule.cssRules, href, [...media, `@media ${rule.media.mediaText}`]);
      } else if (
        typeof CSSSupportsRule !== "undefined" &&
        rule instanceof CSSSupportsRule
      ) {
        walk(rule.cssRules, href, [
          ...media,
          `@supports ${rule.conditionText}`,
        ]);
      }
    }
  };

  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (!rules?.length) continue;
    walk(rules, sheet.href ?? document.baseURI, []);
  }
  if (!pieces.length) return undefined;

  const dataUrls = new Map<string, string>();
  try {
    const entries = await Promise.all(
      Array.from(assets, async (url) => [url, await assetDataUrl(url)] as const),
    );
    for (const [url, dataUrl] of entries) dataUrls.set(url, dataUrl);
  } catch {
    return undefined;
  }

  const css = pieces
    .map((piece) => {
      const style = piece.style.replace(/url\(([^)]+)\)/g, (full, token) => {
        const raw = unquote(String(token ?? ""));
        if (!raw) return full;
        if (raw.startsWith("data:")) return `url("${raw}")`;
        let resolved: string;
        try {
          resolved = new URL(raw, piece.href).href;
        } catch {
          return full;
        }
        const data = dataUrls.get(resolved);
        return data ? `url("${data}")` : full;
      });
      const rule = `${piece.selectors.join(", ")} { ${style} }`;
      return piece.media.reduceRight(
        (inner, media) => `${media} { ${inner} }`,
        rule,
      );
    })
    .join("\n");

  try {
    scopedThemeCss(css);
  } catch {
    return undefined;
  }
  return css;
}

/**
 * Materializes the bundled CSS of an era profile so a duplicated theme can
 * expose it in the advanced editor. Assets are inlined as Base64 data URLs.
 */
export function profileThemeCss(
  profile?: AdvancedTheme["profile"],
  colorway?: AdvancedTheme["colorway"],
): Promise<string | undefined> {
  if (!profile) return Promise.resolve(undefined);
  const key = `${profile}|${colorway ?? ""}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const task = buildProfileCss(profile, colorway).catch(() => undefined);
  cache.set(key, task);
  return task;
}
