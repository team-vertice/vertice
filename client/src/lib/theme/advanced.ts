import {
  ADVANCED_THEME_COLORWAYS,
  ADVANCED_THEME_MOTIONS,
  ADVANCED_THEME_PROFILES,
  type AdvancedTheme,
  type AdvancedThemeAsset,
  type Theme,
} from "@/types/theme";
import {
  IMAGE_MIME,
  validateAdvancedThemeCssDetailed,
  type AdvancedCssDiagnostic,
} from "@shared/theme";
import {
  ACCOUNT_ASSET_PREFIX,
  themeAssetUrl,
} from "@/lib/theme/local-library";
import { absoluteThemeUrl } from "./url";
import "./advanced-motion.css";

const ASSET_REFERENCE = /url\(\s*(["']?)\[(\d+)\]\1\s*\)/gi;
const ASSET_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export class ThemeCssError extends Error {
  diagnostics: AdvancedCssDiagnostic[];

  constructor(diagnostics: AdvancedCssDiagnostic[]) {
    super("css");
    this.name = "ThemeCssError";
    this.diagnostics = diagnostics;
  }
}

function browserCssError(message: string): ThemeCssError {
  return new ThemeCssError([
    { line: 1, column: 1, message, code: "syntax" },
  ]);
}

export function scopedThemeCss(input: string): string {
  const validation = validateAdvancedThemeCssDetailed(input);
  if (!validation.ok) throw new ThemeCssError(validation.diagnostics);
  const css = input.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  if (!css) return "";
  // Keep saved CSS self-contained and inside the app shell. The theme store
  // and its editors are portals outside this scope.
  let sheet: CSSStyleSheet;
  try {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(`@scope (.app-shell) { ${css} }`);
  } catch {
    throw browserCssError(
      "CSS inválido: verifique chaves, parênteses, seletores e declarações.",
    );
  }
  const rules = sheet.cssRules;
  if (
    rules.length !== 1 ||
    !rules[0]!.cssText.startsWith("@scope ") ||
    !(rules[0] as CSSGroupingRule).cssRules.length
  )
    throw browserCssError(
      "CSS inválido ou sem regras aplicáveis: verifique seletores e declarações.",
    );
  return rules[0]!.cssText;
}

// Theme profiles style the app with selectors such as
// `html[data-theme-profile] .sidebar .x`. Without extra weight, a user's
// `.sidebar { ... }` would lose to them, so the saved CSS could not edit a
// duplicated preset. The boost keeps every rule inside `.app-shell`.
const BOOST = ":root:root:root:root:root:root:root:root";

function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    const char = list[i];
    if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (char === "," && depth === 0) {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function boostSelector(selector: string): string {
  const rest = selector.replace(/^(?:html|:root)(?![\w-])\s*/i, "");
  if (rest !== selector) return `${BOOST} ${rest}`.trim();
  if (/^\.app-shell(?![\w-])/.test(selector)) return `${BOOST} ${selector}`;
  return `${BOOST} .app-shell ${selector}`;
}

function boostRules(rules: CSSRuleList): string {
  let out = "";
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule) {
      const selectors = splitSelectors(rule.selectorText).map(boostSelector);
      out += `${selectors.join(",")}{${rule.style.cssText}}`;
    } else if (rule instanceof CSSMediaRule) {
      out += `@media ${rule.media.mediaText}{${boostRules(rule.cssRules)}}`;
    } else if (rule instanceof CSSSupportsRule) {
      out += `@supports ${rule.conditionText}{${boostRules(rule.cssRules)}}`;
    } else if (rule instanceof CSSKeyframesRule) {
      out += rule.cssText;
    }
  }
  return out;
}

export function boostedThemeCss(input: string): string {
  scopedThemeCss(input);
  const css = input.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  if (!css) return "";
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return boostRules(sheet.cssRules);
}

function cleanAdvancedAssets(input: unknown): AdvancedThemeAsset[] | undefined {
  if (input === undefined || input === null) return undefined;
  if (!Array.isArray(input) || input.length > 128) throw new Error("asset");
  return input.map((item) => {
    if (!item || typeof item !== "object") throw new Error("asset");
    const record = item as Partial<AdvancedThemeAsset>;
    const id = String(record.id ?? "").trim();
    const mime = String(record.mime ?? "").trim().toLowerCase();
    if (!ASSET_ID.test(id) || !IMAGE_MIME.has(mime))
      throw new Error("asset");
    const name =
      String(record.name ?? "")
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, 160) || "file";
    const url = String(record.url ?? "").trim();
    const size = Number(record.size);
    return {
      id,
      name,
      mime,
      ...(Number.isFinite(size) && size >= 0 ? { size } : {}),
      ...(url ? { url } : {}),
    };
  });
}

export function normalizeAdvancedTheme(
  input: unknown,
): AdvancedTheme | undefined {
  if (!input || typeof input !== "object") return undefined;
  const {
    css,
    motion,
    profile,
    colorway,
    assets: rawAssets,
  } = input as Partial<AdvancedTheme> & { assets?: unknown };
  if (
    typeof css !== "string" ||
    !motion ||
    !ADVANCED_THEME_MOTIONS.includes(motion)
  )
    throw new Error("css");
  scopedThemeCss(css);
  const assets = cleanAdvancedAssets(rawAssets);
  ASSET_REFERENCE.lastIndex = 0;
  const references = [...css.matchAll(ASSET_REFERENCE)].map((match) =>
    Number(match[2]),
  );
  if (references.some((index) => index >= (assets?.length ?? 0)))
    throw new Error("asset");
  const validProfile =
    profile && ADVANCED_THEME_PROFILES.includes(profile) ? profile : undefined;
  return {
    css,
    colorway:
      validProfile && colorway && ADVANCED_THEME_COLORWAYS.includes(colorway)
        ? colorway
        : undefined,
    motion,
    profile: validProfile,
    ...(assets?.length ? { assets } : {}),
  };
}

let applyGeneration = 0;
const assetUrlCache = new Map<string, Promise<string | null>>();

function resolveThemeAssetUrl(id: string): Promise<string | null> {
  const cached = assetUrlCache.get(id);
  if (cached) return cached;
  const task = themeAssetUrl(id).catch(() => null);
  assetUrlCache.set(id, task);
  return task;
}

async function resolveAdvancedAsset(asset?: AdvancedThemeAsset): Promise<string | null> {
  if (!asset) return null;
  if (asset.id?.startsWith(ACCOUNT_ASSET_PREFIX))
    return resolveThemeAssetUrl(asset.id);
  if (asset.url) return absoluteThemeUrl(asset.url);
  if (asset.id) return resolveThemeAssetUrl(asset.id);
  return null;
}

async function resolveAdvancedCss(
  css: string,
  assets?: AdvancedThemeAsset[],
): Promise<string> {
  ASSET_REFERENCE.lastIndex = 0;
  const indexes = new Set(
    [...css.matchAll(ASSET_REFERENCE)].map((match) => Number(match[2])),
  );
  if (!indexes.size) return css;
  const entries = await Promise.all(
    [...indexes].map(async (index) => {
      const asset = assets?.[index];
      if (!asset) return [index, null] as const;
      return [index, await resolveAdvancedAsset(asset)] as const;
    }),
  );
  const urls = new Map(entries);
  ASSET_REFERENCE.lastIndex = 0;
  return css.replace(ASSET_REFERENCE, (full, _quote, raw) => {
    const url = urls.get(Number(raw));
    if (!url) return full;
    return `url("${url.replace(/"/g, '\\"')}")`;
  });
}

const STYLE_ID = "vertice-advanced-theme";
const ASSET_REFERENCE_TEST = /url\(\s*(["']?)\[(\d+)\]\1\s*\)/i;
const ADVANCED_DATASET_KEYS = [
  "themeMotion",
  "themeProfile",
  "themeColorway",
] as const;
const boostedCache = new Map<string, string>();

function setDatasetValue(
  root: HTMLElement,
  key: (typeof ADVANCED_DATASET_KEYS)[number],
  value: string | undefined,
) {
  if (value) {
    if (root.dataset[key] !== value) root.dataset[key] = value;
  } else if (root.dataset[key] !== undefined) {
    delete root.dataset[key];
  }
}

function clearAdvancedTheme(root: HTMLElement) {
  for (const key of ADVANCED_DATASET_KEYS)
    setDatasetValue(root, key, undefined);
  document.getElementById(STYLE_ID)?.remove();
}

function writeAdvancedStyle(css: string) {
  const existing = document.getElementById(STYLE_ID);
  if (!css) {
    existing?.remove();
    return;
  }
  if (existing) {
    if (existing.textContent !== css) existing.textContent = css;
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = css;
  document.head.append(style);
}

function cachedBoostedThemeCss(css: string): string {
  const cached = boostedCache.get(css);
  if (cached !== undefined) return cached;
  const boosted = boostedThemeCss(css);
  if (boostedCache.size >= 8) {
    const oldest = boostedCache.keys().next().value;
    if (oldest !== undefined) boostedCache.delete(oldest);
  }
  boostedCache.set(css, boosted);
  return boosted;
}

/**
 * Applies or clears the active advanced theme. The previous stylesheet and
 * dataset stay in place until the next CSS (including asset URLs) is ready, and
 * re-applying the same theme is a no-op, so opening panels never flashes the
 * styled surfaces.
 */
export function applyAdvancedTheme(theme?: Theme): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  const root = document.documentElement;
  const advanced = theme?.advanced;
  const generation = ++applyGeneration;
  if (!advanced || !ADVANCED_THEME_MOTIONS.includes(advanced.motion)) {
    clearAdvancedTheme(root);
    return Promise.resolve();
  }
  let css: string;
  try {
    css = cachedBoostedThemeCss(advanced.css);
  } catch {
    clearAdvancedTheme(root);
    return Promise.resolve();
  }
  const profile =
    advanced.profile && ADVANCED_THEME_PROFILES.includes(advanced.profile)
      ? advanced.profile
      : undefined;
  const colorway =
    profile &&
    advanced.colorway &&
    ADVANCED_THEME_COLORWAYS.includes(advanced.colorway)
      ? advanced.colorway
      : undefined;
  const commit = (resolved: string) => {
    if (generation !== applyGeneration) return;
    setDatasetValue(
      root,
      "themeMotion",
      advanced.motion !== "default" ? advanced.motion : undefined,
    );
    setDatasetValue(root, "themeProfile", profile);
    setDatasetValue(root, "themeColorway", colorway);
    writeAdvancedStyle(resolved);
  };
  if (!css) {
    commit("");
    return Promise.resolve();
  }
  if (!ASSET_REFERENCE_TEST.test(css)) {
    commit(css);
    return Promise.resolve();
  }
  return resolveAdvancedCss(css, advanced.assets)
    .then((resolved) => commit(resolved))
    .catch(() => commit(css));
}
