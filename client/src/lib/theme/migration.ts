// One-time migration from the old per-account localStorage/IndexedDB layout
// to the device-wide local library. Old keys stay in place as a backup; the
// migration marker lives in the new storage (userData on the desktop).
import {
  loadThemeState,
  readThemeAsset,
  themeStateExists,
  themeStorageKey,
} from "./storage";
import {
  ACCOUNT_ASSET_PREFIX,
  DEVICE_MIGRATION_VERSION,
  type DeviceThemeLibrary,
} from "./local-library";
import type {
  AccountThemeCache,
  AccountThemeLink,
  Theme,
  ThemePreferences,
  SoundPack,
  SoundSlot,
  SoundSource,
} from "@/types/theme";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function oldKeys(): string[] {
  const base = themeStorageKey(null);
  const keys: string[] = [];
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key) continue;
      if (key === base || key.startsWith(`${base}:user:`)) keys.push(key);
    }
  } catch {
    /* private mode */
  }
  return keys;
}

export function ownerFromLegacyKey(key: string): string | null {
  const base = themeStorageKey(null);
  if (key === base) return null;
  const prefix = `${base}:user:`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

function stripAccountMetadata(theme: Theme): Theme {
  const { sync: _sync, ...local } = theme;
  return local;
}

async function migrateAsset(
  id: string,
  kind: "background" | "sound",
  library: DeviceThemeLibrary,
  migrated: Map<string, string>,
): Promise<string> {
  const known = migrated.get(id);
  if (known) return known;
  const record = await readThemeAsset(id);
  if (!record) {
    // The old blob may already be gone. Keep the id so the theme is not
    // silently modified; the preview will fall back if it cannot resolve it.
    migrated.set(id, id);
    return id;
  }
  const next = await library.saveAsset(record.blob, {
    name: record.name,
    mime: record.mime,
    kind,
  });
  migrated.set(id, next);
  return next;
}

async function migrateTheme(
  theme: Theme,
  library: DeviceThemeLibrary,
  assets: Map<string, string>,
): Promise<Theme> {
  const next = clone(stripAccountMetadata(theme));
  if (next.background.kind === "media" && next.background.assetId) {
    next.background.assetId = await migrateAsset(
      next.background.assetId,
      "background",
      library,
      assets,
    );
  }
  const overrides = next.soundOverrides as
    | Partial<Record<SoundSlot, SoundSource>>
    | undefined;
  for (const [slot, source] of Object.entries(next.soundOverrides ?? {})) {
    if (source?.kind !== "asset" || !overrides) continue;
    overrides[slot as SoundSlot] = {
      kind: "asset",
      assetId: await migrateAsset(source.assetId, "sound", library, assets),
    };
  }
  return next;
}

async function migratePack(
  pack: SoundPack,
  library: DeviceThemeLibrary,
  assets: Map<string, string>,
): Promise<SoundPack> {
  const next = clone(pack);
  const slots = next.slots as Partial<Record<string, SoundSource>>;
  for (const [slot, source] of Object.entries(slots)) {
    if (source?.kind !== "asset") continue;
    slots[slot] = {
      kind: "asset",
      assetId: await migrateAsset(source.assetId, "sound", library, assets),
    };
  }
  return next;
}

function mergeById<T extends { id: string }>(base: T[], extra: T[]): T[] {
  const byId = new Map(base.map((item) => [item.id, item]));
  for (const item of extra) if (!byId.has(item.id)) byId.set(item.id, item);
  return [...byId.values()];
}

/**
 * Reads every old per-account namespace and merges the device-origin themes and
 * packs into the new local library, copying their assets.
 */
export async function migrateDeviceLibrary(
  library: DeviceThemeLibrary,
): Promise<void> {
  const version = await library.migrationState();
  if (version >= DEVICE_MIGRATION_VERSION) return;

  const current = await library.loadLibrary();
  const themes = [...current.themes];
  const packs = [...current.packs];
  const assets = new Map<string, string>();
  const seen = new Set(themes.map((theme) => theme.id));

  for (const key of oldKeys()) {
    const stored = loadThemeState(key);
    for (const theme of stored.themes) {
      if (theme.origin === "account") continue;
      if (seen.has(theme.id)) continue;
      seen.add(theme.id);
      themes.push(await migrateTheme(theme, library, assets));
    }
    for (const pack of stored.packs) {
      if (!packs.some((item) => item.id === pack.id))
        packs.push(await migratePack(pack, library, assets));
    }
  }

  await library.saveLibrary({ version: 1, themes, packs });
  await library.markMigrated(DEVICE_MIGRATION_VERSION);
}

function linksFromLegacy(stored: ReturnType<typeof loadThemeState>) {
  const links: Record<string, AccountThemeLink> = {};
  for (const theme of stored.themes) {
    if (theme.origin !== "device" || !theme.sync?.remoteId) continue;
    links[theme.id] = {
      localId: theme.id,
      remoteId: theme.sync.remoteId,
      serverUrl: theme.sync.serverUrl ?? "",
      state: theme.sync.state === "dirty" ? "dirty" : "synced",
      version: theme.sync.version,
    };
  }
  return links;
}

function preferencesFromLegacy(
  stored: ReturnType<typeof loadThemeState>,
): ThemePreferences {
  return {
    version: 1,
    activeId: stored.activeId,
    selectedPackId: stored.selectedPackId,
    dismissedForced: stored.dismissedForced,
    baselineId: stored.baselineId,
    forced: stored.forced,
    pendingDeletes: stored.pendingDeletes ?? [],
    accountLinks: linksFromLegacy(stored),
    serverUrl: stored.serverUrl ?? null,
  };
}

function prefixAccountAssets(theme: Theme): Theme {
  const next = clone(theme);
  if (next.background.kind === "media" && next.background.assetId)
    next.background.assetId = `${ACCOUNT_ASSET_PREFIX}${next.background.assetId}`;
  const overrides = next.soundOverrides as
    | Partial<Record<SoundSlot, SoundSource>>
    | undefined;
  for (const [slot, source] of Object.entries(next.soundOverrides ?? {})) {
    if (source?.kind !== "asset" || !overrides) continue;
    overrides[slot as SoundSlot] = {
      kind: "asset",
      assetId: `${ACCOUNT_ASSET_PREFIX}${source.assetId}`,
    };
  }
  return next;
}

async function migrateAccountCache(
  library: DeviceThemeLibrary,
  scope: string,
  stored: ReturnType<typeof loadThemeState>,
): Promise<void> {
  const themed = stored.themes
    .filter((theme) => theme.origin === "account")
    .map(prefixAccountAssets);
  if (themed.length === 0) return;
  const cacheScope = `account:${scope}`;
  const cached = await library.loadPreferences<AccountThemeCache>(cacheScope);
  const themes = mergeById(cached?.themes ?? [], themed);
  await library.savePreferences(cacheScope, { version: 1, themes });
}

/**
 * Migrates the old namespace of one owner into the new per-server/user
 * preferences. Account themes move to the account cache for the current scope.
 * It is called lazily when the store knows which account and server are active.
 */
export async function migrateLegacyPreferences(
  library: DeviceThemeLibrary,
  ownerId: string | null,
  scope: string,
): Promise<ThemePreferences | null> {
  const existing = await library.loadPreferences<ThemePreferences>(scope);
  if (existing) return existing;
  const key = themeStorageKey(ownerId);
  if (!themeStateExists(key)) return null;
  const stored = loadThemeState(key);
  await migrateAccountCache(library, scope, stored);
  const preferences = preferencesFromLegacy(stored);
  await library.savePreferences(scope, preferences);
  return preferences;
}
