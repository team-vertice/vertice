// Camera quality options come from the device itself: a 480p camera must not
// offer 1080p, and a 30 fps camera must not offer 60 fps. The screen has its own
// quality in webrtc/quality.ts; the camera lives on the stage card and is
// adjusted independently.

export interface CameraQuality {
  /** Height in pixels (360, 480, 720, 1080, 1440 or 2160). */
  height: number;
  /** Frames per second. */
  fps: number;
}

export interface CameraCapabilities {
  maxWidth: number;
  maxHeight: number;
  maxFps: number;
}

export const DEFAULT_CAMERA_QUALITY: CameraQuality = { height: 720, fps: 30 };

const HEIGHTS = [2160, 1440, 1080, 720, 480, 360];
const FRAME_RATES = [60, 30, 24, 15];

/**
 * Qualities the device can actually deliver, from the highest to the lowest.
 *
 * Only the highest resolution gets the extra frame rates: offering 60 fps at
 * every resolution would fill the selector with almost identical options.
 */
export function availableQualities(
  capabilities: CameraCapabilities | null,
): CameraQuality[] {
  const maxHeight =
    capabilities && capabilities.maxHeight > 0 ? capabilities.maxHeight : 720;
  const maxFps = capabilities && capabilities.maxFps > 0 ? capabilities.maxFps : 30;

  const heights = HEIGHTS.filter((height) => height <= maxHeight);
  if (!heights.length) heights.push(maxHeight);

  const base = Math.min(30, maxFps);
  const result: CameraQuality[] = [];
  heights.forEach((height, index) => {
    if (index === 0 && maxFps > 30) {
      for (const fps of FRAME_RATES.filter((item) => item > 30 && item <= maxFps))
        result.push({ height, fps });
    }
    result.push({ height, fps: base });
  });
  return result;
}

/**
 * First quality for a camera: 720p30 when it fits, otherwise the best below it.
 */
export function initialQuality(
  capabilities: CameraCapabilities | null,
): CameraQuality {
  const list = availableQualities(capabilities);
  return (
    list.find((item) => item.height === 720 && item.fps === 30) ??
    list.find((item) => item.height <= 720 && item.fps <= 30) ??
    list[list.length - 1] ??
    DEFAULT_CAMERA_QUALITY
  );
}

/**
 * Keeps the chosen quality when the new device supports it; otherwise falls back
 * to the closest one it supports (never above the old height).
 */
export function fitQualityToCapabilities(
  quality: CameraQuality,
  capabilities: CameraCapabilities | null,
): CameraQuality {
  const list = availableQualities(capabilities);
  if (!list.length) return quality;
  const exact = list.find(
    (item) => item.height === quality.height && item.fps === quality.fps,
  );
  if (exact) return exact;
  const sameHeight = list.find((item) => item.height === quality.height);
  if (sameHeight) return sameHeight;
  return (
    list.find((item) => item.height <= quality.height) ??
    list[0] ??
    quality
  );
}

export function qualityLabel(quality: CameraQuality): string {
  return `${quality.height}p · ${quality.fps} fps`;
}

/**
 * Sending ceiling for the camera, by image height. Cameras move more than a
 * static screen, so these values are a bit more generous than the screen ones.
 */
export function maxCameraBandwidth(quality: CameraQuality): number {
  const byHeight: Record<number, number> = {
    360: 700_000,
    480: 1_200_000,
    720: 2_500_000,
    1080: 4_000_000,
    1440: 6_000_000,
    2160: 12_000_000,
  };
  const base = byHeight[quality.height] ?? 2_500_000;
  return Math.round(base * (quality.fps >= 60 ? 1.4 : 1));
}
