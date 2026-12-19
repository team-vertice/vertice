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
    const css = scopedThemeCss(advanced.css);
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
