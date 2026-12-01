import { STORAGE } from "@/config";
import {
  DEFAULT_THEME_ID,
  BUILTIN_SOUND_PACK,
} from "./presets";
import type {
  PersistedThemeState,
  ServerThemeCache,
  SoundPack,
  Theme,
} from "@/types/theme";

const DB_NAME = "vertice-themes";
const DB_STORE = "assets";

export interface ThemeAssetRecord {
  id: string;
  blob: Blob;
  mime: string;
  name: string;
  size: number;
  createdAt: number;
}

const memoryAssets = new Map<string, ThemeAssetRecord>();
const objectUrls = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(DB_STORE))
        database.createObjectStore(DB_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto)
    return crypto.randomUUID();
  return `asset-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function defaultThemeState(): PersistedThemeState {
  return {
    version: 1,
    activeId: DEFAULT_THEME_ID,
    themes: [],
    packs: [],
    selectedPackId: null,
    dismissedForced: [],
    baselineId: null,
    forced: null,
    serverCache: {},
    pendingDeletes: [],
  };
}

function isTheme(value: unknown): value is Theme {
  if (!value || typeof value !== "object") return false;
  const theme = value as Partial<Theme>;
  return (
    typeof theme.id === "string" &&
    typeof theme.name === "string" &&
    Boolean(theme.background) &&
    typeof theme.overlay === "number" &&
    typeof theme.blur === "number"
  );
}

function isPack(value: unknown): value is SoundPack {
  if (!value || typeof value !== "object") return false;
  const pack = value as Partial<SoundPack>;
  return (
    typeof pack.id === "string" &&
    typeof pack.name === "string" &&
    Boolean(pack.slots) &&
    typeof pack.slots === "object"
  );
}

/** Server themes are public: cache them once per device, not per account. */
export const SERVER_CACHE_KEY = `${STORAGE.themes}:server-cache`;

function normalizeServerCache(raw: unknown): Record<string, ServerThemeCache> {
  const cache: Record<string, ServerThemeCache> = {};
  if (!raw || typeof raw !== "object") return cache;
  for (const [url, entry] of Object.entries(
    raw as Record<string, Partial<ServerThemeCache>>,
  )) {
    if (!entry || typeof entry !== "object") continue;
    cache[url] = {
      themes: Array.isArray(entry.themes) ? entry.themes.filter(isTheme) : [],
      packs: Array.isArray(entry.packs) ? entry.packs.filter(isPack) : [],
      ...(typeof entry.savedAt === "number" ? { savedAt: entry.savedAt } : {}),
    };
  }
  return cache;
}

function parseServerCache(
  parsed: Partial<PersistedThemeState>,
): Record<string, ServerThemeCache> {
  const cache = normalizeServerCache(parsed.serverCache);
  // Migrate the old single-server cache.
  if (
    typeof parsed.serverUrl === "string" &&
    Array.isArray(parsed.serverThemes) &&
    !cache[parsed.serverUrl]
  ) {
    cache[parsed.serverUrl] = {
      themes: parsed.serverThemes.filter(isTheme),
      packs: Array.isArray(parsed.serverPacks)
        ? parsed.serverPacks.filter(isPack)
        : [],
    };
  }
  return cache;
}

export function loadServerCache(): Record<string, ServerThemeCache> {
  try {
    const raw = localStorage.getItem(SERVER_CACHE_KEY);
    if (!raw) return {};
    return normalizeServerCache(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveServerCache(cache: Record<string, ServerThemeCache>): void {
  try {
    localStorage.setItem(SERVER_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* private mode: the session keeps working without persistence */
  }
}

export function themeStorageKey(ownerId: string | null): string {
  return ownerId ? `${STORAGE.themes}:user:${ownerId}` : STORAGE.themes;
}

export function themeStateExists(key: string = STORAGE.themes): boolean {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

export function loadThemeState(key: string = STORAGE.themes): PersistedThemeState {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultThemeState();
    const parsed = JSON.parse(raw) as Partial<PersistedThemeState>;
    return {
      version: 1,
      activeId:
        typeof parsed.activeId === "string"
          ? parsed.activeId
          : DEFAULT_THEME_ID,
      themes: Array.isArray(parsed.themes)
        ? parsed.themes.filter(isTheme)
        : [],
      packs: Array.isArray(parsed.packs)
        ? parsed.packs.filter(isPack)
        : [],
      selectedPackId:
        typeof parsed.selectedPackId === "string"
          ? parsed.selectedPackId
          : null,
      dismissedForced: Array.isArray(parsed.dismissedForced)
        ? parsed.dismissedForced.filter(
            (item): item is string => typeof item === "string",
          )
        : [],
      baselineId:
        typeof parsed.baselineId === "string" ? parsed.baselineId : null,
      forced:
        parsed.forced && typeof parsed.forced === "object"
          ? (parsed.forced as PersistedThemeState["forced"])
          : null,
      serverCache: parseServerCache(parsed),
      serverUrl:
        typeof parsed.serverUrl === "string" ? parsed.serverUrl : null,
      pendingDeletes: Array.isArray(parsed.pendingDeletes)
        ? parsed.pendingDeletes.filter(
            (item): item is { remoteId: string; serverUrl?: string } =>
              Boolean(item) && typeof item.remoteId === "string",
          )
        : [],
    };
  } catch {
    return defaultThemeState();
  }
}

export function saveThemeState(
  state: PersistedThemeState,
  key: string = STORAGE.themes,
): void {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    /* private mode: the session keeps working without persistence */
  }
}

export async function saveThemeAsset(
  blob: Blob,
  options: { name?: string; mime?: string } = {},
): Promise<string> {
  const id = newId();
  const record: ThemeAssetRecord = {
    id,
    blob,
    mime: options.mime ?? blob.type ?? "application/octet-stream",
    name: options.name ?? "theme-asset",
    size: blob.size,
    createdAt: Date.now(),
  };
  const database = await openDatabase();
  if (!database) {
    memoryAssets.set(id, record);
    return id;
  }
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(DB_STORE, "readwrite");
    transaction.objectStore(DB_STORE).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
  return id;
}

export async function readThemeAsset(
  id: string,
): Promise<ThemeAssetRecord | null> {
  const inMemory = memoryAssets.get(id);
  if (inMemory) return inMemory;
  const database = await openDatabase();
  if (!database) return null;
  try {
    const transaction = database.transaction(DB_STORE, "readonly");
    const record = await requestResult<ThemeAssetRecord | undefined>(
      transaction.objectStore(DB_STORE).get(id),
    );
    return record ?? null;
  } catch {
    return null;
  }
}

export function forgetThemeAssetUrl(id: string): void {
  const url = objectUrls.get(id);
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* not supported */
  }
  objectUrls.delete(id);
}

export async function themeAssetUrl(id: string): Promise<string | null> {
  const cached = objectUrls.get(id);
  if (cached) return cached;
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function")
    return null;
  const record = await readThemeAsset(id);
  if (!record) return null;
  const url = URL.createObjectURL(record.blob);
  objectUrls.set(id, url);
  return url;
}

export async function deleteThemeAsset(id: string): Promise<void> {
  forgetThemeAssetUrl(id);
  memoryAssets.delete(id);
  const database = await openDatabase();
  if (!database) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(DB_STORE, "readwrite");
      transaction.objectStore(DB_STORE).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } catch {
    /* already gone */
  }
}

export async function listThemeAssetIds(): Promise<string[]> {
  const database = await openDatabase();
  if (!database) return [...memoryAssets.keys()];
  try {
    const transaction = database.transaction(DB_STORE, "readonly");
    return await requestResult<string[]>(
      transaction.objectStore(DB_STORE).getAllKeys() as IDBRequest<string[]>,
    );
  } catch {
    return [...memoryAssets.keys()];
  }
}

export async function pruneThemeAssets(keep: Set<string>): Promise<void> {
  const ids = await listThemeAssetIds();
  await Promise.all(
    ids.filter((id) => !keep.has(id)).map((id) => deleteThemeAsset(id)),
  );
}

/** Built-in pack is always available, even before the store loads. */
export function defaultSoundPack(): SoundPack {
  return BUILTIN_SOUND_PACK;
}
