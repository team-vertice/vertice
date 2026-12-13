/**
 * The Vértice symbol as an SVG string, colored by CSS custom properties:
 * `--brand-accent` (ring, bars and V) and `--brand-canvas` (disk, joint and
 * the outline around the ribbons).
 *
 * The caller passes concrete colors for rasterized icons (tray/window/favicon)
 * or `var(--lime)` / `var(--canvas)` for the React app, so the same geometry
 * follows every theme without a second drawing.
 *
 * Inline uses rely on the `.bm-*` rules in base.css; `brandMarkStyle` embeds
 * the same rules for a standalone SVG or a seasonal composition.
 */
export interface BrandMarkSvgOptions {
  /** Unique prefix for gradient and clip names. */
  id: string;
  accent: string;
  canvas: string;
  /** Pixel size; omit to fill the parent (100%). */
  size?: number | string;
  /** 1 for the bare mark; 2/3 for the inset app icon. */
  markScale?: number;
  /** Adds the dark rounded square used by the app/window icon. */
  rounded?: boolean;
  /** Embeds the CSS rules; needed when the SVG is drawn on a canvas. */
  inlineStyles?: boolean;
}

/** The exact Vértice gradient on the default theme; derived stops elsewhere. */
export function brandStops(accent: string): {
  light: string;
  mid: string;
  dark: string;
} {
  if (accent.trim().toLowerCase() === "#c7f277")
    return { light: "#e8ffb7", mid: "#9bcf4a", dark: "#5f8a2e" };
  return {
    light: `color-mix(in srgb, ${accent} 45%, white)`,
    mid: `color-mix(in srgb, ${accent} 82%, black)`,
    dark: `color-mix(in srgb, ${accent} 50%, black)`,
  };
}

/** The `.bm-*` rules for a standalone SVG. */
export function brandMarkStyle(accent: string): string {
  const stops = brandStops(accent);
  return `<style>
    .bm-canvas { fill: var(--brand-canvas); stroke: var(--brand-canvas); }
    .bm-accent { fill: var(--brand-accent); }
    .bm-stop { stop-color: var(--brand-accent); }
    .bm-ring { stroke: var(--brand-accent); }
    .bm-light { stop-color: var(--brand-light, ${stops.light}); }
    .bm-mid { stop-color: var(--brand-mid, ${stops.mid}); }
    .bm-dark { stop-color: var(--brand-dark, ${stops.dark}); }
  </style>`;
}

/** The defs and shapes of the mark, without the wrapping `<svg>`. */
export function brandMarkContent({ id }: { id: string }): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "") || "brand";
  return `<defs>
    <linearGradient id="${safe}-descending" gradientUnits="userSpaceOnUse" x1="174" y1="256" x2="500" y2="614">
      <stop offset="0" class="bm-light"/>
      <stop offset="1" class="bm-mid"/>
    </linearGradient>
    <linearGradient id="${safe}-ascending" gradientUnits="userSpaceOnUse" x1="850" y1="256" x2="474" y2="768">
      <stop offset="0" class="bm-stop"/>
      <stop offset="1" class="bm-dark"/>
    </linearGradient>
    <clipPath id="${safe}-clip">
      <circle cx="512" cy="512" r="408.8889"/>
    </clipPath>
  </defs>
  <circle cx="512" cy="512" r="480" class="bm-canvas"/>
  <g clip-path="url(#${safe}-clip)">
    <g class="bm-canvas" stroke-width="6" stroke-linejoin="round" transform="translate(512 512) scale(1.4644097) translate(-512 -518)">
      <path fill="url(#${safe}-descending)" d="M173 262H304C334 262 357 275 372 302L500 512C475 567 447 620 404 621 386 621 370 615 358 600Z"/>
      <path fill="url(#${safe}-ascending)" d="M358 600C370 615 386 621 404 621 447 620 475 567 500 512L652 302C667 275 690 262 720 262H851L600 720C581 754 549 774 512 774 475 774 443 754 424 720Z"/>
    </g>
  </g>
  <circle cx="512" cy="764" r="86" class="bm-canvas"/>
  <g class="bm-accent" transform="translate(512 764) rotate(-13) scale(8) translate(-13.5 -13.5)">
    <rect x="7" y="8.5" width="3" height="10" rx="1.5"/>
    <rect x="12" y="6" width="3" height="15" rx="1.5"/>
    <rect x="17" y="10" width="3" height="7" rx="1.5"/>
  </g>
  <circle cx="512" cy="512" r="444.44" fill="none" class="bm-ring" stroke-width="71.11"/>`;
}

export function brandMarkSvg({
  id,
  accent,
  canvas,
  size = "100%",
  markScale = 1,
  rounded = false,
  inlineStyles = false,
}: BrandMarkSvgOptions): string {
  const scale =
    markScale === 1
      ? ""
      : ` transform="translate(512 512) scale(${markScale}) translate(-512 -512)"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024" style="--brand-accent:${accent};--brand-canvas:${canvas}" aria-hidden="true">
  ${inlineStyles ? brandMarkStyle(accent) : ""}
  ${rounded ? `<rect width="1024" height="1024" rx="225" class="bm-canvas"/>` : ""}
  <g${scale}>
    ${brandMarkContent({ id })}
  </g>
</svg>`;
}
