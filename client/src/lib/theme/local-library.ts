// Device-wide theme library. On the desktop it lives in the Electron main
// process (userData) so it survives account changes and server/port changes.
// In the browser/mobile it falls back to localStorage/IndexedDB, which are
// necessarily scoped to the current origin.
import { STORAGE } from "@/config";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import type {
  DeviceThemeLibraryState,
  SoundPack,
  Theme,
  ThemePreferences,
} from "@/types/theme";
import * as browserAssets from "./storage";

export const DEVICE_LIBRARY_KEY = `${STORAGE.themes}:local`;
export const DEVICE_PREFERENCES_PREFIX = `${STORAGE.themes}:local:prefs:`;
export const DEVICE_MIGRATION_KEY = `${STORAGE.themes}:local:migrated`;
export const DEVICE_MIGRATION_VERSION = 1;

export const ACCOUNT_ASSET_PREFIX = "account-cache:";

const isTheme = (value: unknown): value is Theme => {
  if (!value || typeof value !== "object") return false;
  const theme = value as Partial<Theme>;
  return (
    typeof theme.id === "string" &&
    typeof theme.name === "string" &&
    Boolean(theme.background) &&
    typeof theme.overlay === "number" &&
    typeof theme.blur === "number"
  );
};

const isPack = (value: unknown): value is SoundPack => {
  if (!value || typeof value !== "object") return false;
  const pack = value as Partial<SoundPack>;
  return (
    typeof pack.id === "string" &&
    typeof pack.name === "string" &&
    Boolean(pack.slots) &&
    typeof pack.slots === "object"
  );
};

export function emptyDeviceLibrary(): DeviceThemeLibraryState {
  return {
    version: 1,
    themes: [],
    packs: [],
    officialThemes: [],
    officialPacks: [],
    officialRevision: 0,
  };
}

function normalizeLibrary(raw: unknown): DeviceThemeLibraryState {
  if (!raw || typeof raw !== "object") return emptyDeviceLibrary();
  const value = raw as Partial<DeviceThemeLibraryState>;
  return {
    version: 1,
    themes: Array.isArray(value.themes) ? value.themes.filter(isTheme) : [],
    packs: Array.isArray(value.packs) ? value.packs.filter(isPack) : [],
    officialThemes: Array.isArray(value.officialThemes)
      ? value.officialThemes.filter(isTheme)
      : [],
    officialPacks: Array.isArray(value.officialPacks)
      ? value.officialPacks.filter(isPack)
      : [],
    officialRevision: Number(value.officialRevision) || 0,
  };
}

export interface DeviceThemeAssetRecord {
  id: string;
  blob: Blob;
  mime: string;
  name: string;
  size: number;
  createdAt?: number;
}

export interface DeviceThemeLibrary {
  readonly persistentAcrossOrigins: boolean;
  loadLibrary(): Promise<DeviceThemeLibraryState>;
  saveLibrary(state: DeviceThemeLibraryState): Promise<void>;
  saveAsset(
    blob: Blob,
    options?: { name?: string; mime?: string; kind?: "background" | "sound" },
  ): Promise<string>;
  readAsset(id: string): Promise<DeviceThemeAssetRecord | null>;
  deleteAsset(id: string): Promise<void>;
  assetUrl(id: string): Promise<string | null>;
  loadPreferences<T = ThemePreferences>(scope: string): Promise<T | null>;
  savePreferences(scope: string, value: unknown): Promise<void>;
  migrationState(): Promise<number>;
  markMigrated(version?: number): Promise<void>;
}

class DesktopThemeLibrary implements DeviceThemeLibrary {
  readonly persistentAcrossOrigins = true;
  private bridge: NonNullable<
    NonNullable<ReturnType<typeof getDesktopBridge>>["themes"]
  >["local"];

  constructor(
    bridge: NonNullable<
      NonNullable<ReturnType<typeof getDesktopBridge>>["themes"]
    >["local"],
  ) {
    this.bridge = bridge;
  }

  async loadLibrary(): Promise<DeviceThemeLibraryState> {
    return normalizeLibrary(await this.bridge!.load());
  }

  async saveLibrary(state: DeviceThemeLibraryState): Promise<void> {
    await this.bridge!.save(state);
  }

  async saveAsset(
    blob: Blob,
    options: { name?: string; mime?: string; kind?: "background" | "sound" } = {},
  ): Promise<string> {
    const mime = options.mime || blob.type || "application/octet-stream";
    const kind =
      options.kind ??
      (mime.startsWith("audio/") ? "sound" : "background");
    const saved = await this.bridge!.saveAsset({
      bytes: new Uint8Array(await blob.arrayBuffer()),
      mime,
      name: options.name || "theme-asset",
      kind,
    });
    return saved.id;
  }

  async readAsset(id: string): Promise<DeviceThemeAssetRecord | null> {
    const asset = await this.bridge!.readAsset(id);
    if (!asset) return null;
    return {
      id: asset.id,
      blob: new Blob([asset.bytes as BlobPart], {
        type: asset.mime || "application/octet-stream",
      }),
      mime: asset.mime,
      name: asset.name,
      size: asset.size,
    };
  }

  async deleteAsset(id: string): Promise<void> {
    await this.bridge!.deleteAsset(id);
  }

  async assetUrl(id: string): Promise<string | null> {
    // The id is opaque and is validated again by the main process.
    return id ? `vertice-tema://asset/${encodeURIComponent(id)}` : null;
  }

  async loadPreferences<T = ThemePreferences>(scope: string): Promise<T | null> {
    return (await this.bridge!.loadPreferences(scope)) as T | null;
  }

  async savePreferences(scope: string, value: unknown): Promise<void> {
    await this.bridge!.savePreferences(scope, value);
  }

  async migrationState(): Promise<number> {
    return Number(await this.bridge!.migrationState()) || 0;
  }

  async markMigrated(version = DEVICE_MIGRATION_VERSION): Promise<void> {
    await this.bridge!.markMigrated(version);
  }
}

function readLocalJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: the session keeps working without persistence */
  }
}

class BrowserThemeLibrary implements DeviceThemeLibrary {
  readonly persistentAcrossOrigins = false;

  async loadLibrary(): Promise<DeviceThemeLibraryState> {
    return normalizeLibrary(readLocalJson(DEVICE_LIBRARY_KEY));
  }

  async saveLibrary(state: DeviceThemeLibraryState): Promise<void> {
    writeLocalJson(DEVICE_LIBRARY_KEY, state);
  }

  async saveAsset(
    blob: Blob,
    options: { name?: string; mime?: string } = {},
  ): Promise<string> {
    return browserAssets.saveThemeAsset(blob, options);
  }

  async readAsset(id: string): Promise<DeviceThemeAssetRecord | null> {
    return browserAssets.readThemeAsset(id);
  }

  async deleteAsset(id: string): Promise<void> {
    await browserAssets.deleteThemeAsset(id);
  }

  async assetUrl(id: string): Promise<string | null> {
    return browserAssets.themeAssetUrl(id);
  }

  async loadPreferences<T = ThemePreferences>(scope: string): Promise<T | null> {
    return readLocalJson<T>(`${DEVICE_PREFERENCES_PREFIX}${encodeURIComponent(scope)}`);
  }

  async savePreferences(scope: string, value: unknown): Promise<void> {
    writeLocalJson(
      `${DEVICE_PREFERENCES_PREFIX}${encodeURIComponent(scope)}`,
      value,
    );
  }

  async migrationState(): Promise<number> {
    const value = Number(readLocalJson<number>(DEVICE_MIGRATION_KEY));
    return Number.isFinite(value) ? value : 0;
  }

  async markMigrated(version = DEVICE_MIGRATION_VERSION): Promise<void> {
    writeLocalJson(DEVICE_MIGRATION_KEY, version);
  }
}

let cached: DeviceThemeLibrary | null = null;

export function getDeviceThemeLibrary(): DeviceThemeLibrary {
  if (cached) return cached;
  const bridge = getDesktopBridge()?.themes?.local;
  cached = bridge ? new DesktopThemeLibrary(bridge) : new BrowserThemeLibrary();
  return cached;
}

// Compatibility wrappers used by previews, sound notices and theme packages.
export async function saveThemeAsset(
  blob: Blob,
  options: { name?: string; mime?: string } = {},
): Promise<string> {
  return getDeviceThemeLibrary().saveAsset(blob, options);
}

export async function readThemeAsset(
  id: string,
): Promise<DeviceThemeAssetRecord | null> {
  if (id.startsWith(ACCOUNT_ASSET_PREFIX))
    return browserAssets.readThemeAsset(id.slice(ACCOUNT_ASSET_PREFIX.length));
  return getDeviceThemeLibrary().readAsset(id);
}

export async function deleteThemeAsset(id: string): Promise<void> {
  if (id.startsWith(ACCOUNT_ASSET_PREFIX)) {
    await browserAssets.deleteThemeAsset(
      id.slice(ACCOUNT_ASSET_PREFIX.length),
    );
    return;
  }
  return getDeviceThemeLibrary().deleteAsset(id);
}

export async function themeAssetUrl(id: string): Promise<string | null> {
  if (id.startsWith(ACCOUNT_ASSET_PREFIX))
    return browserAssets.themeAssetUrl(id.slice(ACCOUNT_ASSET_PREFIX.length));
  return getDeviceThemeLibrary().assetUrl(id);
}

/**
 * Account assets are a read cache: they stay in IndexedDB (origin-scoped) and
 * are marked with a prefix so the device library and the account cache can
 * share the same Theme shape without confusing their files.
 */
export async function saveAccountThemeAsset(
  blob: Blob,
  options: { name?: string; mime?: string } = {},
): Promise<string> {
  const id = await browserAssets.saveThemeAsset(blob, options);
  return `${ACCOUNT_ASSET_PREFIX}${id}`;
}
