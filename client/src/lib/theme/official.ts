import { serverHttpAddress } from "@/lib/signaling/client";
import type { SoundPack, Theme } from "@/types/theme";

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
      __VERTICE_OFICIAL_TEMAS_URL__?: string;
    }
  ).__VERTICE_OFICIAL_TEMAS_URL__;
  const configured =
    (typeof runtime === "string" && runtime.trim()) ||
    import.meta.env.VITE_OFICIAL_TEMAS_URL ||
    DEFAULT_OFFICIAL_THEMES_URL;
  if (typeof configured === "string" && configured.trim())
    return configured.trim().replace(/\/$/, "");
  return serverHttpAddress().replace(/\/$/, "");
}

/**
 * Public catalog of the build provider. It is deliberately unauthenticated:
 * official themes are available before sign-in and on self-hosted servers.
 */
export async function fetchOfficialCatalog(): Promise<OfficialThemeCatalog> {
  const response = await fetch(`${baseUrl()}/api/themes/official`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = (await response.json()) as Partial<OfficialThemeCatalog>;
  return {
    version: Number(body.version) || 1,
    revision: Number(body.revision) || 0,
    themes: (Array.isArray(body.themes) ? body.themes : []).map((theme) => ({
      ...theme,
      origin: "official" as const,
    })),
    packs: (Array.isArray(body.packs) ? body.packs : []).map((pack) => ({
      ...pack,
      origin: "official" as const,
    })),
  };
}
