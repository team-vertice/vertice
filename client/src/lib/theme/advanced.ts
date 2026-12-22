import {
  ADVANCED_THEME_COLORWAYS,
  ADVANCED_THEME_MOTIONS,
  ADVANCED_THEME_PROFILES,
  type AdvancedTheme,
  type Theme,
} from "@/types/theme";
import "./advanced-motion.css";

const CSS_LIMIT = 24_000;
const functions = new Set(
  (
    "calc min max clamp var rgb rgba hsl hsla oklab oklch color-mix " +
    "linear-gradient radial-gradient conic-gradient repeating-linear-gradient " +
    "blur brightness contrast saturate grayscale drop-shadow " +
    "translate translatex translatey scale rotate cubic-bezier steps polygon circle inset minmax repeat " +
    "is where not nth-child nth-of-type"
  ).split(" "),
);

export function scopedThemeCss(input: string): string {
  if (input.length > CSS_LIMIT) throw new Error("css");
  const css = input.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  if (!css) return "";
  // Keep saved CSS self-contained and inside the app shell. The theme store
  // and its editors are portals outside this scope.
  if (/[\\<]|!\s*important/i.test(css)) throw new Error("css");
  for (const [, rule] of css.matchAll(/@([\w-]+)/g))
    if (!["keyframes", "media", "supports"].includes(rule!.toLowerCase()))
      throw new Error("css");
  for (const [, name] of css.matchAll(/@keyframes\s+([^\s{]+)/gi))
    if (!/^vt-theme-[\w-]+$/.test(name!)) throw new Error("css");
  const functionText = css.replace(
    /url\(\s*(["'])data:image\/(?:png|webp|jpeg);base64,[a-z0-9+/]+=*\1\s*\)/gi,
    "",
  );
  for (const [, name] of functionText.matchAll(/([\w-]+)\(/g))
    if (!functions.has(name!.toLowerCase())) throw new Error("css");

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`@scope (.app-shell) { ${css} }`);
  const rules = sheet.cssRules;
  if (
    rules.length !== 1 ||
    !rules[0]!.cssText.startsWith("@scope ") ||
    !(rules[0] as CSSGroupingRule).cssRules.length
  )
    throw new Error("css");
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

export function normalizeAdvancedTheme(
  input: unknown,
): AdvancedTheme | undefined {
  if (!input || typeof input !== "object") return undefined;
  const { css, motion, profile, colorway } = input as Partial<AdvancedTheme>;
  if (
    typeof css !== "string" ||
    !motion ||
    !ADVANCED_THEME_MOTIONS.includes(motion)
  )
    throw new Error("css");
  scopedThemeCss(css);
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
  };
}

export function applyAdvancedTheme(theme?: Theme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const local = theme?.origin === "device" || theme?.origin === "builtin";
  const advanced = local ? theme?.advanced : undefined;
  const id = "vertice-advanced-theme";
  document.getElementById(id)?.remove();
  delete root.dataset.themeMotion;
  delete root.dataset.themeProfile;
  delete root.dataset.themeColorway;
  if (!advanced) return;
  try {
    const css = boostedThemeCss(advanced.css);
    if (css) {
      const style = document.createElement("style");
      style.id = id;
      style.textContent = css;
      document.head.append(style);
    }
    root.dataset.themeMotion = advanced.motion;
    if (
      advanced.profile &&
      ADVANCED_THEME_PROFILES.includes(advanced.profile)
    ) {
      root.dataset.themeProfile = advanced.profile;
      if (
        advanced.colorway &&
        ADVANCED_THEME_COLORWAYS.includes(advanced.colorway)
      )
        root.dataset.themeColorway = advanced.colorway;
    }
  } catch {
    // A saved theme must remain usable if the renderer cannot apply its CSS.
  }
}
