// Camera quality options come from the device itself: a 480p camera must not
// offer 1080p, and a 30 fps camera must not offer 60 fps. The screen has its own
// quality in webrtc/quality.ts; the camera lives on the stage card and is
// adjusted independently.

export interface CameraQuality {
  /** Height in pixels (360, 480, 720, 1080, 1440 or 2160). */
  altura: number;
  /** Frames per second. */
  fps: number;
}

export interface CameraCapabilities {
  larguraMax: number;
  alturaMax: number;
  fpsMax: number;
}

export const QUALIDADE_PADRAO: CameraQuality = { altura: 720, fps: 30 };

const ALTURAS = [2160, 1440, 1080, 720, 480, 360];
const QUADROS = [60, 30, 24, 15];

/**
 * Qualities the device can actually deliver, from the highest to the lowest.
 *
 * Only the highest resolution gets the extra frame rates: offering 60 fps at
 * every resolution would fill the selector with almost identical options.
 */
export function qualidadesDisponiveis(
  capacidades: CameraCapabilities | null,
): CameraQuality[] {
  const alturaMax =
    capacidades && capacidades.alturaMax > 0 ? capacidades.alturaMax : 720;
  const fpsMax = capacidades && capacidades.fpsMax > 0 ? capacidades.fpsMax : 30;

  const alturas = ALTURAS.filter((altura) => altura <= alturaMax);
  if (!alturas.length) alturas.push(alturaMax);

  const base = Math.min(30, fpsMax);
  const resultado: CameraQuality[] = [];
  alturas.forEach((altura, indice) => {
    if (indice === 0 && fpsMax > 30) {
      for (const fps of QUADROS.filter((item) => item > 30 && item <= fpsMax))
        resultado.push({ altura, fps });
    }
    resultado.push({ altura, fps: base });
  });
  return resultado;
}

/**
 * First quality for a camera: 720p30 when it fits, otherwise the best below it.
 */
export function qualidadeInicial(
  capacidades: CameraCapabilities | null,
): CameraQuality {
  const lista = qualidadesDisponiveis(capacidades);
  return (
    lista.find((item) => item.altura === 720 && item.fps === 30) ??
    lista.find((item) => item.altura <= 720 && item.fps <= 30) ??
    lista[lista.length - 1] ??
    QUALIDADE_PADRAO
  );
}

/**
 * Keeps the chosen quality when the new device supports it; otherwise falls back
 * to the closest one it supports (never above the old height).
 */
export function ajustarQualidadeAoCaps(
  qualidade: CameraQuality,
  capacidades: CameraCapabilities | null,
): CameraQuality {
  const lista = qualidadesDisponiveis(capacidades);
  if (!lista.length) return qualidade;
  const exata = lista.find(
    (item) => item.altura === qualidade.altura && item.fps === qualidade.fps,
  );
  if (exata) return exata;
  const mesmaAltura = lista.find((item) => item.altura === qualidade.altura);
  if (mesmaAltura) return mesmaAltura;
  return (
    lista.find((item) => item.altura <= qualidade.altura) ??
    lista[0] ??
    qualidade
  );
}

export function rotuloDaQualidade(qualidade: CameraQuality): string {
  return `${qualidade.altura}p · ${qualidade.fps} fps`;
}

/**
 * Sending ceiling for the camera, by image height. Cameras move more than a
 * static screen, so these values are a bit more generous than the screen ones.
 */
export function maxBandwidthDaCamera(qualidade: CameraQuality): number {
  const porAltura: Record<number, number> = {
    360: 700_000,
    480: 1_200_000,
    720: 2_500_000,
    1080: 4_000_000,
    1440: 6_000_000,
    2160: 12_000_000,
  };
  const base = porAltura[qualidade.altura] ?? 2_500_000;
  return Math.round(base * (qualidade.fps >= 60 ? 1.4 : 1));
}
