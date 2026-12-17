import { activeSeason, type Season } from "@shared/seasons.js";
import { brandMarkContent, brandMarkStyle, brandMarkSvg } from "./mark";

export interface BrandIconSource {
  accent: string;
  canvas: string;
}

export interface BrandIconDataUrls {
  /** Circular mark for the system tray. */
  tray: string;
  /** Rounded-square mark for the window/taskbar. */
  window: string;
  /** 32 px icon for the browser tab. */
  favicon: string;
  /** 180 px icon for iOS/Android home screens. */
  appleTouch: string;
  /** Scalable favicon kept for browsers that prefer SVG. */
  faviconSvg: string;
}

const hatFiles = new Map<string, Promise<string>>();

/** Reads a seasonal art file once and returns it as an SVG data URL. */
function hatDataUrl(file: string): Promise<string> {
  const cached = hatFiles.get(file);
  if (cached) return cached;
  const pending = fetch(`${import.meta.env.BASE_URL}${file}`)
    .then((response) => {
      if (!response.ok) throw new Error(`season art ${response.status}`);
      return response.text();
    })
    .then(
      (text) =>
        `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`,
    );
  hatFiles.set(file, pending);
  pending.catch(() => hatFiles.delete(file));
  return pending;
}

function seasonalSvg(
  colors: BrandIconSource,
  season: Season,
  hat: string,
  size: number,
  rounded: boolean,
): string {
  const { crop, logo, hat: decoration, viewBox } = season.composition;
  const id = `season-${size}-${rounded ? "round" : "plain"}`;
  const clip = rounded
    ? `<clipPath id="${id}-clip"><rect x="${crop.x}" y="${crop.y}" width="${crop.size}" height="${crop.size}" rx="${crop.size * 0.22}"/></clipPath>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}" style="--brand-accent:${colors.accent};--brand-canvas:${colors.canvas}" aria-hidden="true">
  ${brandMarkStyle(colors.accent)}
  <defs>
    ${clip}
    <filter id="${id}-shadow" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#000000" flood-opacity="0.45"/>
    </filter>
  </defs>
  ${
    rounded
      ? `<rect x="${crop.x}" y="${crop.y}" width="${crop.size}" height="${crop.size}" rx="${crop.size * 0.22}" fill="${colors.canvas}"/>`
      : ""
  }
  <g${rounded ? ` clip-path="url(#${id}-clip)"` : ""}>
    <g transform="translate(${logo.x} ${logo.y}) scale(${logo.size / 1024})">
      ${brandMarkContent({ id: `${id}-brand` })}
    </g>
    <g transform="${decoration.transform}" filter="url(#${id}-shadow)">
      <image href="${hat}" width="${decoration.width}" height="${decoration.height}"/>
    </g>
  </g>
</svg>`;
}

/**
 * Rasterizes the themed mark for the native tray and window icons. During a
 * registered season the same composition is used with the seasonal art, so
 * the app, tray, taskbar and favicon switch together. The renderer owns this
 * because it already has the resolved palette and a canvas; the main process
 * only decodes the PNGs and swaps the native images.
 */
export async function brandIconDataUrls(
  colors: BrandIconSource,
): Promise<BrandIconDataUrls> {
  const season = activeSeason();
  let hat: string | null = null;
  if (season) {
    try {
      hat = await hatDataUrl(season.file);
    } catch {
      hat = null;
    }
  }

  const mark = (size: number, rounded: boolean, id: string) =>
    season && hat
      ? seasonalSvg(colors, season, hat, size, rounded)
      : brandMarkSvg({
          id,
          accent: colors.accent,
          canvas: colors.canvas,
          size,
          markScale: rounded ? 2 / 3 : 1,
          rounded,
          inlineStyles: true,
        });

  const [tray, window, favicon, appleTouch] = await Promise.all([
    rasterize(mark(64, false, "tray"), 64),
    rasterize(mark(256, true, "window"), 256),
    rasterize(mark(32, false, "favicon"), 32),
    rasterize(mark(180, true, "apple"), 180),
  ]);
  const faviconSvg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    mark(64, false, "favicon-svg"),
  )}`;
  return { tray, window, favicon, appleTouch, faviconSvg };
}

function rasterize(svg: string, size: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("canvas unavailable"));
        return;
      }
      context.drawImage(image, 0, 0, size, size);
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => reject(new Error("brand.svg did not render"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}
