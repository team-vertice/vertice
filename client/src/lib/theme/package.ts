import { normalizeAdvancedTheme } from "./advanced";
import { readThemeAsset, saveThemeAsset } from "./local-library";
import type {
  SoundSlot,
  SoundSource,
  Theme,
  ThemeBackground,
} from "@/types/theme";

interface PackagedAsset {
  mime: string;
  name: string;
  data: string;
}

interface ThemePackage {
  format: "vertice-theme";
  version: 1;
  theme: {
    name: string;
    background: ThemeBackground;
    overlay: number;
    blur: number;
    fit: "cover" | "contain";
    position: string;
    palette?: Theme["palette"];
    advanced?: Theme["advanced"];
    soundPackId?: string | null;
    soundOverrides?: Partial<Record<SoundSlot, SoundSource>>;
  };
  assets?: {
    background?: PackagedAsset;
    sounds?: Partial<Record<SoundSlot, PackagedAsset>>;
  };
}

async function toBase64(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < buffer.length; index += chunk)
    binary += String.fromCharCode(...buffer.subarray(index, index + chunk));
  return btoa(binary);
}

function fromBase64(data: string, mime: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mime });
}

export async function exportThemePackage(theme: Theme): Promise<Blob> {
  const payload: ThemePackage = {
    format: "vertice-theme",
    version: 1,
    theme: {
      name: theme.name,
      background:
        theme.background.kind === "media"
          ? { kind: "media", mime: theme.background.mime }
          : theme.background,
      overlay: theme.overlay,
      blur: theme.blur,
      fit: theme.fit,
      position: theme.position,
      palette: theme.palette,
      advanced: theme.advanced,
      soundPackId: theme.soundPackId ?? null,
      soundOverrides: {},
    },
    assets: {},
  };

  if (theme.background.kind === "media" && theme.background.assetId) {
    const asset = await readThemeAsset(theme.background.assetId);
    if (asset)
      payload.assets!.background = {
        mime: asset.mime,
        name: asset.name,
        data: await toBase64(asset.blob),
      };
  }

  for (const [slot, source] of Object.entries(theme.soundOverrides ?? {})) {
    if (source.kind === "asset") {
      const asset = await readThemeAsset(source.assetId);
      if (!asset) continue;
      payload.assets!.sounds ??= {};
      payload.assets!.sounds[slot as SoundSlot] = {
        mime: asset.mime,
        name: asset.name,
        data: await toBase64(asset.blob),
      };
    } else {
      payload.theme.soundOverrides![slot as SoundSlot] = source;
    }
  }

  return new Blob([JSON.stringify(payload)], {
    type: "application/vnd.vertice.theme+json",
  });
}

export interface ImportedTheme {
  theme: Theme;
  assets: {
    background?: string;
    sounds: Partial<Record<SoundSlot, string>>;
  };
}

export async function readThemePackage(file: File): Promise<ImportedTheme> {
  const parsed = JSON.parse(await file.text()) as Partial<ThemePackage>;
  if (parsed.format !== "vertice-theme" || !parsed.theme)
    throw new Error("This file is not a Vértice theme.");
  const advanced = normalizeAdvancedTheme(parsed.theme.advanced);
  const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {
    ...(parsed.theme.soundOverrides ?? {}),
  };
  const assets: ImportedTheme["assets"] = { sounds: {} };

  let background: ThemeBackground = parsed.theme.background ?? {
    kind: "solid",
    color: "#101312",
  };
  if (parsed.assets?.background) {
    const source = parsed.assets.background;
    const blob = fromBase64(source.data, source.mime);
    const assetId = await saveThemeAsset(blob, {
      name: source.name,
      mime: source.mime,
    });
    background = { kind: "media", assetId, mime: source.mime };
    assets.background = assetId;
  }

  for (const [slot, source] of Object.entries(parsed.assets?.sounds ?? {})) {
    if (!source) continue;
    const blob = fromBase64(source.data, source.mime);
    const assetId = await saveThemeAsset(blob, {
      name: source.name,
      mime: source.mime,
    });
    soundOverrides[slot as SoundSlot] = { kind: "asset", assetId };
    assets.sounds[slot as SoundSlot] = assetId;
  }

  return {
    theme: {
      id: `imported-${Date.now()}`,
      name: parsed.theme.name || "Imported theme",
      origin: "device",
      background,
      overlay: parsed.theme.overlay ?? 0,
      blur: parsed.theme.blur ?? 0,
      fit: parsed.theme.fit ?? "cover",
      position: parsed.theme.position ?? "center",
      palette: parsed.theme.palette,
      advanced,
      soundPackId: parsed.theme.soundPackId ?? null,
      soundOverrides,
      sync: { state: "local" },
    },
    assets,
  };
}
