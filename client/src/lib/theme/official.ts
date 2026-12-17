import { serverHttpAddress } from "@/lib/signaling/client";
import type { SoundPack, SoundSource, Theme } from "@/types/theme";

export interface OfficialThemeCatalog {
  version: number;
  revision: number;
  themes: Theme[];
  packs: SoundPack[];
}

const DEFAULT_OFFICIAL_THEMES_URL = "https://vertice.devcesar.com";

function baseUrl(): string {
  const runtime = (
    globalThis as typeof globalThis & {
      __VERTICE_OFFICIAL_THEMES_URL__?: string;
    }
  ).__VERTICE_OFFICIAL_THEMES_URL__;
  const configured =
    (typeof runtime === "string" && runtime.trim()) ||
    import.meta.env.VITE_OFFICIAL_THEMES_URL ||
    import.meta.env.VITE_OFFICIAL_PROVIDER_URL ||
    DEFAULT_OFFICIAL_THEMES_URL;
  if (typeof configured === "string" && configured.trim())
    return configured.trim().replace(/\/$/, "");
  return serverHttpAddress().replace(/\/$/, "");
}

/**
 * Public catalog of the build provider. It is deliberately unauthenticated:
 * official themes are available before sign-in and on self-hosted servers.
 */
function absoluteAssetUrl(url: string, base: string): string {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) || /^(?:data|blob):/i.test(url))
    return url;
  return `${base}${url.startsWith("/") ? "" : "/"}${url}`;
}

function resolveSoundSource(source: SoundSource, base: string): SoundSource {
  if (source.kind !== "url" || !source.url) return source;
  return { ...source, url: absoluteAssetUrl(source.url, base) };
}

function officialTheme(theme: Theme, base: string): Theme {
  const background: Theme["background"] =
    theme.background?.kind === "media" && theme.background.url
      ? {
          ...theme.background,
          url: absoluteAssetUrl(theme.background.url, base),
        }
      : theme.background;
  const soundOverrides = theme.soundOverrides
    ? (Object.fromEntries(
        Object.entries(theme.soundOverrides).map(([slot, source]) => [
          slot,
          source ? resolveSoundSource(source, base) : source,
        ]),
      ) as Theme["soundOverrides"])
    : theme.soundOverrides;
  return { ...theme, origin: "official", background, soundOverrides };
}

function officialPack(pack: SoundPack, base: string): SoundPack {
  const slots = pack.slots
    ? (Object.fromEntries(
        Object.entries(pack.slots).map(([slot, source]) => [
          slot,
          source ? resolveSoundSource(source, base) : source,
        ]),
      ) as SoundPack["slots"])
    : pack.slots;
  return { ...pack, origin: "official", slots };
}

export async function fetchOfficialCatalog(): Promise<OfficialThemeCatalog> {
  const base = baseUrl();
  const response = await fetch(`${base}/api/themes/official`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = (await response.json()) as Partial<OfficialThemeCatalog>;
  return {
    version: Number(body.version) || 1,
    revision: Number(body.revision) || 0,
    themes: (Array.isArray(body.themes) ? body.themes : []).map((theme) =>
      officialTheme(theme, base),
    ),
    packs: (Array.isArray(body.packs) ? body.packs : []).map((pack) =>
      officialPack(pack, base),
    ),
  };
}
