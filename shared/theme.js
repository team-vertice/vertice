// Theme upload limits and media types shared by the browser client, the
// Electron main process and the server. They must be the same everywhere:
// an upload accepted by the editor cannot be rejected by the server, and a
// GIF limit cannot drift between the two.
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
export const MAX_GIF_BYTES = 30 * 1024 * 1024;
export const MAX_SOUND_BYTES = 2 * 1024 * 1024;

export const IMAGE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
]);

export const AUDIO_MIME = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/mp4",
]);

export const ADVANCED_THEME_MOTIONS = [
  "none",
  "fade",
  "lift",
  "snap",
  "glide",
  "bloom",
  "reveal",
  "glint",
];

export const ADVANCED_THEME_PROFILES = [
  "aero7",
  "vista",
  "retro95",
  "xp",
  "aeroglass",
  "snow",
  "mac-classic",
];

export const ADVANCED_THEME_COLORWAYS = [
  "pink",
  "white",
  "graphite",
  "metal",
  "black",
];

const ADVANCED_CSS_FUNCTIONS = new Set(
  (
    "calc min max clamp var rgb rgba hsl hsla oklab oklch color-mix " +
    "linear-gradient radial-gradient conic-gradient repeating-linear-gradient " +
    "blur brightness contrast saturate grayscale drop-shadow " +
    "translate translatex translatey scale rotate cubic-bezier steps polygon circle inset minmax repeat " +
    "is where not nth-child nth-of-type"
  ).split(" "),
);

/** Basic server-side validation matching the browser theme CSS rules. */
export function validateAdvancedThemeCss(input) {
  const css = String(input ?? "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .trim();
  if (!css) return "";
  if (/[\\<]|!\s*important/i.test(css)) throw new Error("css");
  for (const [, rule] of css.matchAll(/@([\w-]+)/g))
    if (!["keyframes", "media", "supports"].includes(rule.toLowerCase()))
      throw new Error("css");
  for (const [, name] of css.matchAll(/@keyframes\s+([^\s{]+)/gi))
    if (!/^vt-theme-[\w-]+$/.test(name)) throw new Error("css");
  const functionText = css.replace(
    /url\(\s*(["'])data:image\/(?:png|webp|jpeg);base64,[a-z0-9+/]+=*\1\s*\)/gi,
    "",
  );
  for (const [, name] of functionText.matchAll(/([\w-]+)\(/g))
    if (!ADVANCED_CSS_FUNCTIONS.has(name.toLowerCase()))
      throw new Error("css");
  return css;
}

export function cleanAdvancedTheme(input) {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "object") throw new Error("css");
  const { css, motion, profile, colorway } = input;
  if (
    typeof css !== "string" ||
    !ADVANCED_THEME_MOTIONS.includes(motion)
  )
    throw new Error("css");
  validateAdvancedThemeCss(css);
  const validProfile =
    typeof profile === "string" && ADVANCED_THEME_PROFILES.includes(profile)
      ? profile
      : undefined;
  const validColorway =
    validProfile &&
    typeof colorway === "string" &&
    ADVANCED_THEME_COLORWAYS.includes(colorway)
      ? colorway
      : undefined;
  return {
    css,
    motion,
    ...(validProfile ? { profile: validProfile } : {}),
    ...(validColorway ? { colorway: validColorway } : {}),
  };
}
