import { create } from "zustand";
import {
  AUDIO_MIME,
  IMAGE_MIME,
  MAX_GIF_BYTES,
  MAX_IMAGE_BYTES,
  MAX_SOUND_BYTES,
} from "@shared/theme";
import { serverHttpAddress } from "@/lib/signaling/client";
import { signalingChannel } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { activeSeason } from "@shared/seasons.js";
import { getDesktopBridge, type ShellPalette } from "@/lib/desktop/bridge";
import {
  brandIconDataUrls,
  type BrandIconDataUrls,
} from "@/lib/brand/icons";
import { brandStops } from "@/lib/brand/mark";
import {
  applyAdvancedTheme,
  normalizeAdvancedTheme,
  ThemeCssError,
} from "@/lib/theme/advanced";
import { profileThemeCss } from "@/lib/theme/profile-css";
import { validateSound } from "@/lib/theme/validation";
import { exportThemePackage, readThemePackage } from "@/lib/theme/package";
import { absoluteThemeUrl } from "@/lib/theme/url";
import {
  createAccountTheme,
  deleteAccountTheme,
  downloadAccountAsset,
  listAccountThemes,
  updateAccountTheme,
  uploadAccountAsset,
} from "@/lib/theme/account";
import { fetchOfficialCatalog } from "@/lib/theme/official";
import { clearSoundCache } from "@/lib/audio/notices";
import { setActiveSoundPack } from "@/lib/audio/sound-packs";
import {
  BUILTIN_SOUND_PACK,
  BUILTIN_THEMES,
  DEFAULT_PALETTE,
  DEFAULT_THEME_ID,
  findBuiltinTheme,
} from "@/lib/theme/presets";
import {
  ACCOUNT_ASSET_PREFIX,
  DEVICE_PREFERENCES_PREFIX,
  deleteThemeAsset,
  getDeviceThemeLibrary,
  readThemeAsset,
  saveAccountThemeAsset,
  saveThemeAsset,
} from "@/lib/theme/local-library";
import {
  migrateDeviceLibrary,
  migrateLegacyPreferences,
} from "@/lib/theme/migration";
import {
  loadServerCache,
  loadThemeState,
  pruneThemeAssets,
  saveServerCache,
  themeStorageKey,
} from "@/lib/theme/storage";
import type {
  AccountThemeCache,
  AdvancedTheme,
  AdvancedThemeAsset,
  AccountThemeLink,
  DeviceThemeLibraryState,
  EditorApplyResult,
  EditorCreateRequest,
  EditorImageFile,
  EditorSoundFile,
  EditorThemePayload,
  EditorThemeSnapshot,
  ForcedTheme,
  SoundPack,
  SoundSlot,
  SoundSource,
  PersistedThemeState,
  ResolvedThemePalette,
  ServerThemeCache,
  Theme,
  ThemeBackground,
  ThemePalette,
  ThemePreferences,
} from "@/types/theme";
import { SOUND_SLOTS } from "@/types/theme";

export interface ThemeDraft {
  id?: string;
  name: string;
  backgroundKind: "solid" | "gradient" | "media";
  color: string;
  from: string;
  to: string;
  angle: number;
  overlay: number;
  blur: number;
  fit: "cover" | "contain";
  position: string;
  palette: ThemePalette;
  soundPackId: string | null;
  soundOverrides: Partial<Record<SoundSlot, SoundSource>>;
  published?: boolean;
}

export interface ThemeAssetFiles {
  background?: File | null;
  sounds?: Partial<Record<SoundSlot, File | null>>;
}

export interface SoundPackDraft {
  id?: string;
  name: string;
  slots: Partial<Record<SoundSlot, SoundSource>>;
}

interface ServerPayload {
  themes?: Theme[];
  packs?: SoundPack[];
  forced?: string | null;
}

interface ThemeStore {
  ready: boolean;
  /** Device-wide local library, shared by every account on this computer. */
  themes: Theme[];
  packs: SoundPack[];
  /** Cache of the current account's themes (server source of truth). */
  accountThemes: Theme[];
  serverThemes: Theme[];
  serverPacks: SoundPack[];
  /** Read-only catalog from the build provider. */
  officialThemes: Theme[];
  officialPacks: SoundPack[];
  officialRevision: number;
  officialBusy: boolean;
  officialError: string | null;
  serverUrl: string | null;
  serverCache: Record<string, ServerThemeCache>;
  activeId: string;
  selectedPackId: string | null;
  dismissedForced: string[];
  baselineId: string | null;
  forced: ForcedTheme | null;
  pendingDeletes: Array<{ remoteId: string; serverUrl?: string }>;
  /** Device themes sent to the current account, keyed by local theme id. */
  accountLinks: Record<string, AccountThemeLink>;
  /** Theme namespace: account id, or null for the device/guest. */
  ownerId: string | null;
  /** Server scope: "local" or the configured server URL. */
  scope: string;
  setOwner: (ownerId: string | null) => Promise<void>;
  accountBusy: boolean;
  accountError: string | null;
  load: () => Promise<void>;
  syncAccount: () => Promise<void>;
  uploadTheme: (id: string) => Promise<void>;
  moveThemeToAccount: (id: string) => Promise<void>;
  copyAccountThemeToDevice: (id: string) => Promise<Theme | null>;
  moveAccountThemeToDevice: (id: string) => Promise<Theme | null>;
  removeThemeFromAccount: (id: string) => Promise<void>;
  publishTheme: (id: string, forced: boolean) => Promise<void>;
  unpublishTheme: (id: string) => Promise<void>;
  exportTheme: (id: string) => Promise<Blob>;
  importTheme: (file: File) => Promise<Theme>;
  buildEditorSnapshot: (id: string) => Promise<EditorThemeSnapshot | null>;
  previewEditorCss: (id: string, css: string) => EditorApplyResult;
  /** Applies a live CSS preview received from another server view. */
  syncEditorPreview: (id: string, css: string) => void;
  /** Reloads the device-wide local library after another view commits it. */
  syncLocalLibrary: () => Promise<void>;
  stageEditorTheme: (
    id: string,
    payload: EditorThemePayload,
  ) => Promise<EditorApplyResult>;
  commitEditorTheme: (
    id: string,
    payload: EditorThemePayload,
  ) => Promise<EditorApplyResult>;
  restoreEditorTheme: (baseTheme: Theme) => Promise<void>;
  createEditorTheme: (request: EditorCreateRequest) => Promise<Theme>;
  renameTheme: (id: string, name: string) => Promise<Theme>;
  applyTheme: (id: string) => void;
  saveAdvancedTheme: (
    draft: { id?: string; name: string; advanced: AdvancedTheme },
    sounds: NonNullable<ThemeAssetFiles["sounds"]>,
  ) => Promise<Theme>;
  saveTheme: (draft: ThemeDraft, files?: ThemeAssetFiles) => Promise<Theme>;
  deleteTheme: (id: string) => Promise<void>;
  duplicateTheme: (id: string, name?: string) => Promise<Theme | null>;
  saveSoundPack: (
    draft: SoundPackDraft,
    files?: { sounds?: Partial<Record<SoundSlot, File | null>> },
  ) => Promise<SoundPack>;
  deleteSoundPack: (id: string) => Promise<void>;
  selectSoundPack: (id: string | null) => void;
  loadServerThemes: (serverUrl?: string | null) => Promise<void>;
  loadOfficialThemes: (force?: boolean) => Promise<void>;
  duplicateOfficialPack: (id: string) => Promise<SoundPack | null>;
  leaveServer: () => void;
  dismissForced: () => void;
  allThemes: () => Theme[];
  allPacks: () => SoundPack[];
}

function newId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto)
    return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function defaultPreferences(): ThemePreferences {
  return {
    version: 1,
    activeId: DEFAULT_THEME_ID,
    selectedPackId: null,
    dismissedForced: [],
    baselineId: null,
    forced: null,
    pendingDeletes: [],
    accountLinks: {},
    serverUrl: null,
  };
}

function currentServerScope(): string {
  return useCall.getState().mode === "local" ? "local" : serverHttpAddress();
}

function preferencesScope(scope: string, ownerId: string | null): string {
  return `${scope}|${ownerId ?? "guest"}`;
}

function accountCacheScope(scope: string, ownerId: string | null): string {
  return `account:${scope}|${ownerId ?? "guest"}`;
}

function preferencesOf(state: ThemeStore): ThemePreferences {
  return {
    version: 1,
    activeId: state.activeId,
    selectedPackId: state.selectedPackId,
    dismissedForced: state.dismissedForced.slice(-80),
    baselineId: state.baselineId,
    forced: state.forced,
    pendingDeletes: state.pendingDeletes,
    accountLinks: state.accountLinks,
    serverUrl: state.serverUrl,
  };
}

async function hostThemeBridge(): Promise<
  NonNullable<ReturnType<typeof getDesktopBridge>>["themes"] | null
> {
  const bridge = getDesktopBridge();
  if (!bridge?.themes) return null;
  try {
    const server =
      typeof bridge.servidor === "function" ? await bridge.servidor() : null;
    if (server && (!server.embutido || server.configurado)) return null;
  } catch {
    return null;
  }
  return bridge.themes;
}

async function saveDevice(state: ThemeStore): Promise<void> {
  await getDeviceThemeLibrary().saveLibrary({
    version: 1,
    themes: state.themes,
    packs: state.packs,
    officialThemes: state.officialThemes,
    officialPacks: state.officialPacks,
    officialRevision: state.officialRevision,
  });
}

async function savePreferences(state: ThemeStore): Promise<void> {
  if (!state.ready) return;
  const library = getDeviceThemeLibrary();
  await library.savePreferences(
    preferencesScope(state.scope, state.ownerId),
    preferencesOf(state),
  );
  await library.savePreferences(
    accountCacheScope(state.scope, state.ownerId),
    { version: 1, themes: state.accountThemes } satisfies AccountThemeCache,
  );
}

function resolveServerCache(
  stored?: PersistedThemeState,
): Record<string, ServerThemeCache> {
  const device = loadServerCache();
  const legacy = stored?.serverCache ?? {};
  const legacyKeys = Object.keys(legacy);
  if (legacyKeys.length === 0) return device;
  const merged = { ...legacy, ...device };
  if (Object.keys(merged).length !== Object.keys(device).length) {
    saveServerCache(merged);
  }
  return merged;
}

function collectAssetIds(themes: Theme[], packs: SoundPack[]): Set<string> {
  const ids = new Set<string>();
  for (const theme of themes) {
    if (theme.background.kind === "media" && theme.background.assetId)
      ids.add(theme.background.assetId);
    for (const asset of theme.advanced?.assets ?? [])
      if (asset?.id) ids.add(asset.id);
    for (const source of Object.values(theme.soundOverrides ?? {}))
      if (source?.kind === "asset") ids.add(source.assetId);
  }
  for (const pack of packs)
    for (const source of Object.values(pack.slots))
      if (source?.kind === "asset") ids.add(source.assetId);
  return ids;
}

function collectAllAssetIds(state?: ThemeStore): Set<string> {
  const ids = new Set<string>();
  if (state) {
    for (const id of collectAssetIds(state.themes, state.packs))
      ids.add(
        id.startsWith(ACCOUNT_ASSET_PREFIX)
          ? id.slice(ACCOUNT_ASSET_PREFIX.length)
          : id,
      );
    for (const id of collectAssetIds(state.accountThemes, []))
      ids.add(
        id.startsWith(ACCOUNT_ASSET_PREFIX)
          ? id.slice(ACCOUNT_ASSET_PREFIX.length)
          : id,
      );
  }
  try {
    const base = themeStorageKey(null);
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key) continue;
      if (key === base || key.startsWith(`${base}:user:`)) {
        const stored = loadThemeState(key);
        for (const id of collectAssetIds(stored.themes, stored.packs))
          ids.add(id);
        continue;
      }
      if (key.startsWith(DEVICE_PREFERENCES_PREFIX)) {
        try {
          const stored = JSON.parse(localStorage.getItem(key) ?? "null") as {
            themes?: Theme[];
            packs?: SoundPack[];
          } | null;
          if (stored)
            for (const id of collectAssetIds(
              stored.themes ?? [],
              stored.packs ?? [],
            ))
              ids.add(
                id.startsWith(ACCOUNT_ASSET_PREFIX)
                  ? id.slice(ACCOUNT_ASSET_PREFIX.length)
                  : id,
              );
        } catch {
          /* ignore a broken cache entry */
        }
      }
    }
  } catch {
    /* private mode */
  }
  return ids;
}

async function pruneLocalAssets(state: ThemeStore): Promise<void> {
  // On the desktop the device assets live in userData and the main library
  // prunes them itself. IndexedDB still holds account caches for other users,
  // whose metadata is in the main-process preferences; leave them alone.
  if (getDeviceThemeLibrary().persistentAcrossOrigins) return;
  await pruneThemeAssets(collectAllAssetIds(state)).catch(() => undefined);
}

function themeFromBackground(
  draft: ThemeDraft,
  existing: Theme | undefined,
  backgroundAssetId?: string,
): ThemeBackground {
  if (draft.backgroundKind === "solid")
    return { kind: "solid", color: draft.color };
  if (draft.backgroundKind === "gradient")
    return {
      kind: "gradient",
      from: draft.from,
      to: draft.to,
      angle: draft.angle,
    };
  if (backgroundAssetId)
    return { kind: "media", assetId: backgroundAssetId, mime: "image/*" };
  if (existing?.background.kind === "media") return existing.background;
  return { kind: "solid", color: draft.color };
}

async function fileToSource(file: File): Promise<SoundSource> {
  const assetId = await saveThemeAsset(file, {
    name: file.name,
    mime: file.type,
  });
  return { kind: "asset", assetId };
}

const INLINE_IMAGE_DATA_URL =
  /url\(\s*(["']?)data:image\/(png|jpeg|jpg|webp|avif|gif);base64,([a-z0-9+/]+=*)\1\s*\)/gi;

function decodeBase64Image(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function inlineImageMime(raw: string): { mime: string; extension: string } {
  const value = raw.toLowerCase();
  const normalized = value === "jpg" ? "jpeg" : value;
  return {
    mime: `image/${normalized}`,
    extension: normalized === "jpeg" ? "jpg" : normalized,
  };
}

/**
 * Converts Base64 images embedded in advanced CSS into sequential local theme
 * assets. The CSS references them as url([index]); the saved theme carries only
 * metadata, keeping CSS and library storage small.
 */
async function materializeInlineThemeAssets(advanced: AdvancedTheme): Promise<{
  advanced: AdvancedTheme;
  createdIds: string[];
}> {
  const matches = [...advanced.css.matchAll(INLINE_IMAGE_DATA_URL)];
  if (!matches.length) return { advanced, createdIds: [] };
  const assets: AdvancedThemeAsset[] = Array.isArray(advanced.assets)
    ? advanced.assets.map((asset) => ({ ...asset }))
    : [];
  const createdIds: string[] = [];
  const indexByData = new Map<string, number>();
  try {
    for (const match of matches) {
      const rawMime = match[2] ?? "";
      const data = match[3] ?? "";
      const { mime, extension } = inlineImageMime(rawMime);
      const key = `${mime};${data}`;
      if (indexByData.has(key)) continue;
      let bytes: Uint8Array;
      try {
        bytes = decodeBase64Image(data);
      } catch {
        throw new Error("inline-asset");
      }
      const limit =
        mime === "image/gif" ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
      if (!bytes.length || bytes.length > limit)
        throw new Error("inline-asset");
      const name = `inline-${assets.length + 1}.${extension}`;
      const id = await saveThemeAsset(
        new Blob([bytes as BlobPart], { type: mime }),
        { name, mime },
      );
      createdIds.push(id);
      const index = assets.length;
      assets.push({ id, name, mime, size: bytes.length });
      indexByData.set(key, index);
    }
  } catch (error) {
    for (const id of createdIds)
      await deleteThemeAsset(id).catch(() => undefined);
    throw error;
  }
  const css = advanced.css.replace(
    INLINE_IMAGE_DATA_URL,
    (full, _quote, rawMime, data) => {
      const { mime } = inlineImageMime(String(rawMime ?? ""));
      const index = indexByData.get(`${mime};${String(data ?? "")}`);
      return index === undefined ? full : `url([${index}])`;
    },
  );
  return {
    advanced: {
      ...advanced,
      css,
      ...(assets.length ? { assets } : {}),
    },
    createdIds,
  };
}

const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\))$/i;

function safeColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const text = value.trim();
  if (!COLOR_PATTERN.test(text)) return fallback;
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    try {
      if (!CSS.supports("color", text)) return fallback;
    } catch {
      return fallback;
    }
  }
  return text;
}

function hexParts(color: string): [number, number, number] | null {
  const text = color.trim();
  const short = /^#([0-9a-f]{3})$/i.exec(text);
  if (short) {
    const value = short[1]!;
    return [
      parseInt(value[0]! + value[0]!, 16),
      parseInt(value[1]! + value[1]!, 16),
      parseInt(value[2]! + value[2]!, 16),
    ];
  }
  const long = /^#([0-9a-f]{6})/i.exec(text);
  if (!long) return null;
  const value = long[1]!;
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function luminance(color: string): number {
  const parts = hexParts(color);
  if (!parts) return 0.2;
  const [r, g, b] = parts.map((part) => {
    const channel = part / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function onAccent(accent: string): string {
  return luminance(accent) > 0.48 ? "#0b0d0c" : "#ffffff";
}

function contrastRatio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function bestInk(surface: string, dark: string, light: string): string {
  const surfaceL = luminance(surface);
  return contrastRatio(surfaceL, luminance(dark)) >=
    contrastRatio(surfaceL, luminance(light))
    ? dark
    : light;
}

function readableColor(color: string, surface: string): string {
  const surfaceL = luminance(surface);
  if (contrastRatio(surfaceL, luminance(color)) >= 4.5) return color;
  const parts = hexParts(color);
  if (!parts) return color;
  const target = surfaceL > 0.5 ? 0 : 255;
  for (let step = 1; step <= 20; step += 1) {
    const factor = step / 20;
    const mixed = parts.map((part) =>
      Math.round(part + (target - part) * factor),
    );
    const hex = `#${mixed
      .map((part) => part.toString(16).padStart(2, "0"))
      .join("")}`;
    if (contrastRatio(surfaceL, luminance(hex)) >= 4.5) return hex;
  }
  return target === 0 ? "#000000" : "#ffffff";
}

function mix(color: string, target: string, amount: number): string {
  const a = hexParts(color);
  const b = hexParts(target);
  if (!a || !b) return color;
  return `#${a
    .map((part, index) =>
      Math.round(part + (b[index]! - part) * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function darken(color: string, amount: number): string {
  const parts = hexParts(color);
  if (!parts) return color;
  const factor = Math.max(0, 1 - amount);
  return `#${parts
    .map((part) =>
      Math.round(part * factor)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function lineColor(ink: string): string {
  const parts = hexParts(ink);
  if (!parts) return "rgba(224, 231, 218, 0.09)";
  return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, 0.1)`;
}

export function resolvePalette(
  input?: Partial<ThemePalette>,
): ResolvedThemePalette {
  const palette: ThemePalette = { ...DEFAULT_PALETTE, ...(input ?? {}) };
  const accent = safeColor(palette.accent, DEFAULT_PALETTE.accent);
  const panel = safeColor(palette.panel, DEFAULT_PALETTE.panel);
  const muted = safeColor(palette.muted, DEFAULT_PALETTE.muted);
  const danger = safeColor(palette.danger, DEFAULT_PALETTE.danger);
  const warning = safeColor(palette.warning, DEFAULT_PALETTE.warning);
  const dangerText = readableColor(danger, panel);
  const warningText = readableColor(warning, panel);
  return {
    ...palette,
    accent,
    panel,
    muted,
    danger,
    warning,
    online: safeColor(input?.online, "#22c55e"),
    away: safeColor(input?.away, "#f0c674"),
    busy: safeColor(input?.busy, "#ef806b"),
    offline: safeColor(input?.offline, "#8e938e"),
    avatarA: safeColor(input?.avatarA, accent),
    avatarB: safeColor(input?.avatarB, dangerText),
    avatarC: safeColor(input?.avatarC, warningText),
    avatarD: safeColor(input?.avatarD, "#baa9ee"),
    bot: safeColor(input?.bot, "#9dc0ff"),
    mention: safeColor(input?.mention, accent),
    link: safeColor(input?.link, accent),
    commandPrefix: safeColor(input?.commandPrefix, accent),
    commandName: safeColor(input?.commandName, "#f0c674"),
    attachment: safeColor(input?.attachment, accent),
    preview: safeColor(input?.preview, accent),
  };
}

let publishedBrandKey = "";

/** Favicons are document links, so they follow the same palette as the app. */
function applyFavicon(icons: BrandIconDataUrls): void {
  if (typeof document === "undefined") return;
  for (const link of document.querySelectorAll<HTMLLinkElement>("link[rel]")) {
    const rel = link.rel.toLowerCase();
    if (rel === "icon" && link.type === "image/svg+xml")
      link.href = icons.faviconSvg;
    else if (rel === "icon") link.href = icons.favicon;
    else if (rel === "shortcut icon") {
      link.href = icons.favicon;
      link.type = "image/png";
    } else if (rel === "apple-touch-icon") link.href = icons.appleTouch;
  }
}

/**
 * The tray and the taskbar are native, so they cannot read CSS variables.
 * The renderer rasterizes the themed mark and hands the PNGs to the main
 * process whenever the resolved palette changes. The browser favicon is
 * updated in the same pass.
 */
function publishBrandIcons(accent: string, canvas: string): void {
  if (typeof document === "undefined" || typeof Image === "undefined") return;
  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent))
    return;
  const key = `${accent}|${canvas}|${activeSeason()?.id ?? ""}`;
  if (key === publishedBrandKey) return;
  publishedBrandKey = key;
  void brandIconDataUrls({ accent, canvas })
    .then((icons) => {
      applyFavicon(icons);
      const shell = getDesktopBridge()?.shell;
      if (shell?.brand)
        shell.brand({ tray: icons.tray, window: icons.window });
    })
    .catch(() => {
      publishedBrandKey = "";
    });
}

/**
 * Re-applies the active theme when the calendar crosses into or out of a
 * seasonal window (for example December 1 and January 1). Called by a timer in
 * main.tsx; the BrandMark has its own timer for the in-app overlay.
 */
export function refreshBrandSeason(): void {
  const state = useTheme.getState();
  const theme = findThemeIn(state, state.activeId);
  if (theme) {
    applyPalette(theme);
    publishShellRetro();
  }
}

let lastShellPalette: ShellPalette | null = null;
let lastShellThemeKey = "";
const SHELL_RETRO_VARS = [
  "bar",
  "window-bar",
  "window-ink",
  "panel",
  "button",
  "active",
  "edge",
  "ink",
  "stroke",
  "radius",
  "control-radius",
] as const;

/**
 * The shell is another renderer, so era themes (gradient bars, square or
 * rounded corners) reach it as resolved values once the profile is applied.
 * Also reads custom --retro-* values from advanced CSS. Repeated calls with the
 * same resolved theme are ignored, avoiding rebuilds while panels open.
 */
function publishShellRetro(): void {
  if (typeof document === "undefined" || !lastShellPalette) return;
  const shell = getDesktopBridge()?.shell;
  if (!shell) return;
  const style = getComputedStyle(document.documentElement);
  const retro: Record<string, string> = {};
  for (const name of SHELL_RETRO_VARS) {
    const value = style.getPropertyValue(`--retro-${name}`).trim();
    if (value && value.length <= 800 && !/url\(|[;{}<>]/i.test(value))
      retro[name] = value;
  }
  const palette: ShellPalette = { ...lastShellPalette };
  if (Object.keys(retro).length) palette.retro = retro;
  const key = JSON.stringify(palette);
  if (key === lastShellThemeKey) return;
  lastShellThemeKey = key;
  shell.theme(palette);
}

function paletteStyleVariables(theme: Theme | undefined): {
  vars: Record<string, string>;
  shell: ShellPalette;
} {
  const palette = resolvePalette(theme?.palette);
  const accent = palette.accent;
  const canvas = safeColor(palette.canvas, DEFAULT_PALETTE.canvas);
  const panel = palette.panel;
  const panelSoft = safeColor(palette.panelSoft, DEFAULT_PALETTE.panelSoft);
  const ink = safeColor(palette.ink, DEFAULT_PALETTE.ink);
  const inkLight = safeColor(
    palette.inkLight,
    DEFAULT_PALETTE.inkLight ?? "#101312",
  );
  const muted = palette.muted;
  const danger = palette.danger;
  const warning = palette.warning;
  const dangerText = readableColor(danger, panel);
  const warningText = readableColor(warning, panel);
  const accentText = readableColor(accent, panel);
  const inkCanvas = bestInk(canvas, ink, inkLight);
  const inkPanel = bestInk(panel, ink, inkLight);
  const inkPanelSoft = bestInk(panelSoft, ink, inkLight);
  const field = panel;
  const inkField = bestInk(field, ink, inkLight);
  const brand = brandStops(accent);
  const vars: Record<string, string> = {
    "--lime": accent,
    "--lime-text": accentText,
    "--lime-dark": darken(accent, 0.25),
    "--brand-light": brand.light,
    "--brand-mid": brand.mid,
    "--brand-dark": brand.dark,
    // Hover must follow the accent and always move away from the text color, so
    // the same rule works on dark and light themes.
    "--lime-hover": mix(
      accent,
      onAccent(accent) === "#ffffff" ? "#000000" : "#ffffff",
      0.12,
    ),
    "--canvas": canvas,
    "--panel": panel,
    "--panel-soft": panelSoft,
    "--ink": inkCanvas,
    "--ink-light": inkLight,
    "--ink-canvas": inkCanvas,
    "--ink-panel": inkPanel,
    "--ink-panel-soft": inkPanelSoft,
    "--ink-field": inkField,
    "--field": field,
    "--muted": muted,
    "--faint": muted,
    "--line": lineColor(inkCanvas),
    "--coral": dangerText,
    "--yellow": warningText,
    "--erro": dangerText,
    "--on-accent": onAccent(accent),
    "--status-online": palette.online,
    "--status-away": palette.away,
    "--status-busy": palette.busy,
    "--status-offline": palette.offline,
    "--avatar-a": palette.avatarA,
    "--avatar-b": palette.avatarB,
    "--avatar-c": palette.avatarC,
    "--avatar-d": palette.avatarD,
    "--avatar-a-ink": onAccent(palette.avatarA),
    "--avatar-b-ink": onAccent(palette.avatarB),
    "--avatar-c-ink": onAccent(palette.avatarC),
    "--avatar-d-ink": onAccent(palette.avatarD),
    "--bot": palette.bot,
    "--on-bot": onAccent(palette.bot),
    "--mention": palette.mention,
    "--on-mention": onAccent(palette.mention),
    "--link": palette.link,
    "--command-prefix": palette.commandPrefix,
    "--command-name": palette.commandName,
    "--attachment": palette.attachment,
    "--preview": palette.preview,
  };
  return {
    vars,
    shell: {
      accent,
      canvas,
      panel,
      panelSoft,
      ink: inkCanvas,
      inkPanel,
      inkCanvas,
      muted,
      danger,
    },
  };
}

const BACKGROUND_POSITIONS = new Set([
  "center",
  "top",
  "bottom",
  "left",
  "right",
]);

function applyBackgroundVariables(theme: Theme | undefined): void {
  const root = document.documentElement.style;
  const overlay =
    Math.max(0, Math.min(80, Number(theme?.overlay) || 0)) / 100;
  const overlayColor = `rgba(0, 0, 0, ${overlay})`;
  root.setProperty(
    "--theme-bg-overlay",
    `linear-gradient(${overlayColor}, ${overlayColor})`,
  );
  root.setProperty(
    "--theme-bg-fit",
    theme?.fit === "contain" ? "contain" : "cover",
  );
  root.setProperty(
    "--theme-bg-position",
    theme?.position && BACKGROUND_POSITIONS.has(theme.position)
      ? theme.position
      : "center",
  );
  const blur =
    theme?.background.kind === "media"
      ? Math.max(0, Math.min(24, Number(theme.blur) || 0))
      : 0;
  root.setProperty(
    "--theme-bg-filter",
    blur > 0 ? `blur(${blur}px)` : "none",
  );
  root.setProperty(
    "--theme-bg-transform",
    blur > 0 ? "scale(1.04)" : "none",
  );
  if (theme?.background.kind === "solid") {
    root.setProperty(
      "--theme-bg-color",
      safeColor(theme.background.color, DEFAULT_PALETTE.canvas),
    );
    root.setProperty("--theme-bg-gradient", "none");
    return;
  }
  if (theme?.background.kind === "gradient") {
    const from = safeColor(theme.background.from, "#112b36");
    const to = safeColor(theme.background.to, "#0b1018");
    const angle = Number(theme.background.angle);
    root.setProperty("--theme-bg-color", from);
    root.setProperty(
      "--theme-bg-gradient",
      `linear-gradient(${Number.isFinite(angle) ? angle : 135}deg, ${from}, ${to})`,
    );
    return;
  }
  root.setProperty(
    "--theme-bg-color",
    safeColor(theme?.palette?.canvas, DEFAULT_PALETTE.canvas),
  );
  root.setProperty("--theme-bg-gradient", "none");
}

/**
 * Represents a theme's structured fields (palette and background) as editable
 * advanced CSS. The values reference root aliases set by applyPalette and
 * AppBackground, so editing the theme fields still updates the copy. Media
 * backgrounds stay external and are referenced through --theme-bg-image.
 */
function themeCssRepresentation(
  theme: Theme,
  backgroundAssetIndex?: number,
): string {
  const { vars } = paletteStyleVariables(theme);
  const declarations = Object.keys(vars).map(
    (name) => `${name}: var(--theme-${name.slice(2)});`,
  );
  const backgroundLayer =
    backgroundAssetIndex !== undefined
      ? `url([${backgroundAssetIndex}])`
      : "var(--theme-bg-image, var(--theme-bg-gradient, none))";
  return [
    ".app-shell {",
    "  position: relative;",
    "  isolation: isolate;",
    ...declarations.map((line) => `  ${line}`),
    "}",
    ".app-shell::before {",
    '  content: "";',
    "  position: absolute;",
    "  inset: 0;",
    "  z-index: -1;",
    "  background-color: var(--theme-bg-color, transparent);",
    `  background-image: var(--theme-bg-overlay, none), ${backgroundLayer};`,
    "  background-repeat: no-repeat;",
    "  background-position: var(--theme-bg-position, center);",
    "  background-size: var(--theme-bg-fit, cover);",
    "  filter: var(--theme-bg-filter, none);",
    "  transform: var(--theme-bg-transform, none);",
    "}",
  ].join("\n");
}

const LEGACY_GENERATED_LINE =
  /^  (?:--[\w-]+: var\(--theme-[\w-]+\);|background-(?:color|image|repeat|position|size): .+;)$/;

function isLegacyGeneratedThemeCss(css: string): boolean {
  if (css.includes(".app-shell::before") || !css.includes("--theme-lime"))
    return false;
  const lines = css.split("\n");
  if (lines[0] !== ".app-shell {" || lines[lines.length - 1] !== "}")
    return false;
  return lines.slice(1, -1).every((line) => LEGACY_GENERATED_LINE.test(line));
}

function upgradeLegacyGeneratedThemeCss(theme: Theme): Theme {
  if (!theme.advanced || !isLegacyGeneratedThemeCss(theme.advanced.css))
    return theme;
  return {
    ...theme,
    advanced: {
      ...theme.advanced,
      css: themeCssRepresentation(theme),
    },
  };
}

function applyPalette(theme: Theme | undefined): void {
  if (typeof document === "undefined") return;
  const { vars, shell } = paletteStyleVariables(theme);
  const root = document.documentElement.style;
  for (const [name, value] of Object.entries(vars)) {
    root.setProperty(name, value);
    root.setProperty(`--theme-${name.slice(2)}`, value);
  }
  applyBackgroundVariables(theme);
  // The shell is a separate renderer. It follows the resolved palette plus
  // retro values once the active theme (and any advanced CSS) is applied;
  // applySounds/publishShellRetro sends the merged result exactly once.
  lastShellPalette = shell;
  publishBrandIcons(shell.accent, shell.canvas);
}

function findThemeIn(state: ThemeStore, id: string): Theme | undefined {
  return (
    state.themes.find((theme) => theme.id === id) ??
    state.accountThemes.find((theme) => theme.id === id) ??
    state.serverThemes.find((theme) => theme.id === id) ??
    state.officialThemes.find((theme) => theme.id === id) ??
    findBuiltinTheme(id)
  );
}

function findPackIn(state: ThemeStore, id: string | null): SoundPack | undefined {
  if (!id) return undefined;
  return (
    state.packs.find((pack) => pack.id === id) ??
    state.serverPacks.find((pack) => pack.id === id) ??
    state.officialPacks.find((pack) => pack.id === id) ??
    (BUILTIN_SOUND_PACK.id === id ? BUILTIN_SOUND_PACK : undefined)
  );
}

const AUDIO_EXT_BY_MIME: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
};

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
  m4a: "audio/mp4",
};

function audioMimeForName(name: string, fallback = "audio/mpeg"): string {
  const clean = String(name ?? "").split(/[?#]/)[0] ?? "";
  const extension = clean.split(".").pop()?.toLowerCase() ?? "";
  return AUDIO_MIME_BY_EXT[extension] ?? fallback;
}

function audioExtensionFor(mime: string, name = ""): string {
  const clean = String(name ?? "").split(/[?#]/)[0] ?? "";
  const extension = clean.split(".").pop()?.toLowerCase() ?? "";
  return (
    AUDIO_EXT_BY_MIME[String(mime ?? "").toLowerCase()] ??
    (AUDIO_MIME_BY_EXT[extension] ? extension : "mp3")
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    const slice = bytes.subarray(index, index + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(data: string): Uint8Array {
  const clean = String(data ?? "").replace(/^data:[^,]*;base64,/i, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function blobToBase64(blob: Blob): Promise<string> {
  return bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
}

function soundFileName(slot: SoundSlot, mime: string, original = ""): string {
  return `${slot}.${audioExtensionFor(mime, original)}`;
}

async function resolveSoundBlob(source: SoundSource): Promise<{
  blob: Blob;
  mime: string;
  name: string;
}> {
  if (source.kind === "asset") {
    const record = await readThemeAsset(source.assetId);
    if (!record) throw new Error("sound-asset");
    const mime =
      record.mime && record.mime.startsWith("audio/")
        ? record.mime
        : record.blob.type || audioMimeForName(record.name);
    return { blob: record.blob, mime, name: record.name || "sound" };
  }
  if (source.kind === "builtin") {
    const base =
      typeof document !== "undefined"
        ? document.baseURI
        : "http://localhost/";
    const url = new URL(`assets/sounds/${source.file}`, base).href;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const name = source.file.split("/").pop() || source.file;
    const mime =
      blob.type && blob.type.startsWith("audio/")
        ? blob.type
        : audioMimeForName(name);
    return { blob, mime, name };
  }
  const url = absoluteThemeUrl(source.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  const name = source.url.split(/[?#]/)[0]?.split("/").pop() || "sound";
  const mime =
    blob.type && blob.type.startsWith("audio/")
      ? blob.type
      : audioMimeForName(name);
  return { blob, mime, name };
}

export const useTheme = create<ThemeStore>((set, get) => {
  const applyLibrary = (
    library: DeviceThemeLibraryState,
    preferences: ThemePreferences,
    accountThemes: Theme[],
    scope: string,
    ownerId: string | null,
  ) => {
    const officialThemes = library.officialThemes ?? [];
    const knownIds = new Set([
      ...library.themes.map((theme) => theme.id),
      ...accountThemes.map((theme) => theme.id),
      ...officialThemes.map((theme) => theme.id),
      ...BUILTIN_THEMES.map((theme) => theme.id),
    ]);
    const cache = resolveServerCache();
    const target =
      preferences.serverUrl ??
      (scope === "local" ? serverHttpAddress() : scope);
    const cachedServer = cache[target] ?? null;
    const serverThemes = cachedServer?.themes ?? [];
    const serverPacks = cachedServer?.packs ?? [];
    for (const theme of serverThemes) knownIds.add(theme.id);
    const activeId =
      [
        preferences.activeId,
        preferences.forced?.baselineId,
        preferences.baselineId,
      ].find((id) => id && knownIds.has(id)) ?? DEFAULT_THEME_ID;
    set({
      ready: true,
      ownerId,
      scope,
      themes: library.themes,
      packs: library.packs,
      accountThemes,
      serverThemes,
      serverPacks,
      officialThemes,
      officialPacks: library.officialPacks ?? [],
      officialRevision: Number(library.officialRevision) || 0,
      serverUrl: target,
      serverCache: cache,
      activeId,
      selectedPackId: preferences.selectedPackId,
      dismissedForced: preferences.dismissedForced,
      baselineId: preferences.baselineId,
      forced: preferences.forced,
      pendingDeletes: preferences.pendingDeletes,
      accountLinks: preferences.accountLinks,
    });
    applySounds();
  };

  const applySounds = () => {
    const state = get();
    const theme = findThemeIn(state, state.activeId);
    applyPalette(theme);
    void applyAdvancedTheme(theme).then(() => publishShellRetro());
    const selected = findPackIn(state, state.selectedPackId);
    const embedded = findPackIn(state, theme?.soundPackId ?? null);
    setActiveSoundPack(
      selected ?? embedded ?? BUILTIN_SOUND_PACK,
      theme?.soundOverrides ?? {},
    );
    clearSoundCache();
  };

  const copyAssetToDevice = async (
    id: string,
    kind: "background" | "sound",
  ): Promise<string> => {
    const asset = await readThemeAsset(id);
    if (!asset) return id;
    return saveThemeAsset(asset.blob, { name: asset.name, mime: asset.mime });
  };

  /**
   * Account themes need a local copy of every uploaded file: the create/update
   * response only names the asset, so without this the theme preview loses the
   * background as soon as the device copy is moved or deleted.
   */
  const cacheAccountAsset = async (
    blob: Blob,
    saved: { url: string; mime?: string },
    name: string,
  ): Promise<{ assetId?: string; url?: string; mime: string }> => {
    const mime = saved.mime || blob.type || "application/octet-stream";
    try {
      const assetId = await saveAccountThemeAsset(blob, { name, mime });
      return { assetId, mime };
    } catch {
      return { url: saved.url, mime };
    }
  };

  const copyToDevice = async (
    source: Theme,
    name = source.name,
  ): Promise<Theme> => {
    let background: ThemeBackground = source.background;
    if (background.kind === "media") {
      if (background.assetId?.startsWith(ACCOUNT_ASSET_PREFIX)) {
        const assetId = await copyAssetToDevice(
          background.assetId,
          "background",
        );
        background = { ...background, assetId };
      } else if (background.url) {
        try {
          const blob =
            source.origin === "account"
              ? await downloadAccountAsset(background.url)
              : await fetch(absoluteThemeUrl(background.url)).then((response) => {
                  if (!response.ok) throw new Error(`HTTP ${response.status}`);
                  return response.blob();
                });
          const assetId = await saveThemeAsset(blob, {
            name: `${source.name}-background`,
            mime: blob.type || background.mime,
          });
          background = {
            kind: "media",
            assetId,
            mime: blob.type || background.mime,
          };
        } catch {
          /* keep the remote URL */
        }
      }
    }

    const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {};
    for (const [slot, sound] of Object.entries(source.soundOverrides ?? {})) {
      if (sound.kind === "asset" && sound.assetId.startsWith(ACCOUNT_ASSET_PREFIX)) {
        soundOverrides[slot as SoundSlot] = {
          kind: "asset",
          assetId: await copyAssetToDevice(sound.assetId, "sound"),
        };
      } else if (sound.kind === "url") {
        try {
          const blob =
            source.origin === "account"
              ? await downloadAccountAsset(sound.url)
              : await fetch(absoluteThemeUrl(sound.url)).then((response) => {
                  if (!response.ok) throw new Error(`HTTP ${response.status}`);
                  return response.blob();
                });
          const assetId = await saveThemeAsset(blob, {
            name: `${source.name}-${slot}`,
            mime: blob.type || "audio/mpeg",
          });
          soundOverrides[slot as SoundSlot] = { kind: "asset", assetId };
          continue;
        } catch {
          /* keep the remote source */
        }
        soundOverrides[slot as SoundSlot] = sound;
      } else {
        soundOverrides[slot as SoundSlot] = sound;
      }
    }

    let advanced = source.advanced
      ? {
          ...source.advanced,
          ...(source.advanced.assets
            ? {
                assets: source.advanced.assets.map((asset) => ({ ...asset })),
              }
            : {}),
        }
      : undefined;
    if (advanced?.assets?.length) {
      const copiedAssets: AdvancedThemeAsset[] = [];
      for (const asset of advanced.assets) {
        let next: AdvancedThemeAsset = { ...asset };
        if (asset.id?.startsWith(ACCOUNT_ASSET_PREFIX)) {
          const localId = await copyAssetToDevice(asset.id, "background");
          if (localId) next = { ...next, id: localId };
          delete next.url;
        } else if (asset.url) {
          try {
            const blob =
              source.origin === "account"
                ? await downloadAccountAsset(asset.url)
                : await fetch(absoluteThemeUrl(asset.url)).then((response) => {
                    if (!response.ok)
                      throw new Error(`HTTP ${response.status}`);
                    return response.blob();
                  });
            const recordMime = (blob.type || "").split(";")[0]?.trim().toLowerCase() ?? "";
            const mime = IMAGE_MIME.has(recordMime) ? recordMime : asset.mime;
            const id = await saveThemeAsset(blob, {
              name: asset.name || `${source.name}-asset`,
              mime,
            });
            next = { ...next, id, mime };
            delete next.url;
          } catch {
            /* keep the remote URL when the download fails */
          }
        }
        copiedAssets.push(next);
      }
      advanced = { ...advanced, assets: copiedAssets };
    }
    if (advanced?.profile && !advanced.css?.trim()) {
      const materialized = await profileThemeCss(
        advanced.profile,
        advanced.colorway,
      );
      if (materialized) advanced = { ...advanced, css: materialized };
    }
    if (!advanced?.css?.trim()) {
      const assets = [...(advanced?.assets ?? [])];
      let backgroundIndex: number | undefined;
      if (background.kind === "media" && background.assetId) {
        let index = assets.findIndex((asset) => asset.id === background.assetId);
        if (index < 0) {
          const record = await readThemeAsset(background.assetId).catch(
            () => null,
          );
          index = assets.length;
          const recordMime = record?.mime?.toLowerCase() ?? "";
          const backgroundMime = String(background.mime ?? "").toLowerCase();
          const mime = IMAGE_MIME.has(recordMime)
            ? recordMime
            : IMAGE_MIME.has(backgroundMime)
              ? backgroundMime
              : "image/png";
          assets.push({
            id: background.assetId,
            name: `${source.name}-background`.slice(0, 160),
            mime,
            ...(record?.size !== undefined ? { size: record.size } : {}),
          });
        }
        backgroundIndex = index;
      }
      advanced = {
        ...(advanced ?? {}),
        ...(assets.length ? { assets } : {}),
        css: themeCssRepresentation(source, backgroundIndex),
        motion: advanced?.motion ?? "default",
      };
    }
    if (advanced?.css) {
      try {
        advanced = (await materializeInlineThemeAssets(advanced)).advanced;
      } catch {
        /* keep the saved CSS if an inline image cannot be converted */
      }
    }

    const theme: Theme = {
      ...source,
      advanced,
      id: newId("theme"),
      name,
      origin: "device",
      background,
      soundOverrides,
      sync: undefined,
      forced: false,
      published: false,
      publishedId: undefined,
    };
    const themes = [...get().themes, theme];
    set({ themes });
    await saveDevice(get());
    await savePreferences(get());
    return theme;
  };

  const applyForced = (theme: Theme, serverUrl: string) => {
    const state = get();
    const revision = Number(theme.revision ?? 0);
    const key = `${serverUrl}:${theme.id}:${revision}`;
    if (state.dismissedForced.includes(key)) return;
    const baselineId =
      state.forced?.baselineId ??
      (state.activeId === theme.id ? state.baselineId : state.activeId) ??
      DEFAULT_THEME_ID;
    const forced: ForcedTheme = {
      key,
      themeId: theme.id,
      eventId: theme.id,
      serverUrl,
      baselineId: baselineId || DEFAULT_THEME_ID,
      revision,
      endsAt: theme.endsAt,
    };
    set({ forced, activeId: theme.id, baselineId: forced.baselineId });
    applySounds();
    void savePreferences(get());
  };

  const restoreBaseline = () => {
    const state = get();
    if (!state.forced) return;
    const activeId = state.forced.baselineId || state.baselineId || DEFAULT_THEME_ID;
    set({ activeId, forced: null, baselineId: null });
    applySounds();
    void savePreferences(get());
  };

  const buildEditorSnapshotFor = async (
    theme: Theme,
  ): Promise<EditorThemeSnapshot> => {
    const state = get();
    let assets: AdvancedThemeAsset[] = (theme.advanced?.assets ?? []).map(
      (asset) => ({ ...asset }),
    );
    const advancedBase: AdvancedTheme = {
      css: theme.advanced?.css ?? "",
      motion: theme.advanced?.motion ?? "fade",
      ...(theme.advanced?.profile ? { profile: theme.advanced.profile } : {}),
      ...(theme.advanced?.colorway
        ? { colorway: theme.advanced.colorway }
        : {}),
    };
    let css = advancedBase.css;
    if (!css.trim()) {
      if (advancedBase.profile) {
        const materialized = await profileThemeCss(
          advancedBase.profile,
          advancedBase.colorway,
        ).catch(() => undefined);
        if (materialized?.trim()) css = materialized;
      }
      if (!css.trim()) {
        let backgroundIndex: number | undefined;
        const background = theme.background;
        if (background.kind === "media" && background.assetId) {
          const backgroundAssetId = background.assetId;
          let index = assets.findIndex(
            (asset) => asset.id === backgroundAssetId,
          );
          if (index < 0) {
            const record = await readThemeAsset(backgroundAssetId).catch(
              () => null,
            );
            const backgroundMime =
              String(background.mime ?? "")
                .split(";")[0]
                ?.trim()
                .toLowerCase() ?? "";
            const mime = IMAGE_MIME.has(record?.mime ?? "")
              ? record!.mime
              : IMAGE_MIME.has(backgroundMime)
                ? backgroundMime
                : "image/png";
            assets.push({
              id: backgroundAssetId,
              name: `${theme.name}-background`.slice(0, 160),
              mime,
              ...(record?.size !== undefined ? { size: record.size } : {}),
            });
            index = assets.length - 1;
          }
          backgroundIndex = index;
        }
        css = themeCssRepresentation(theme, backgroundIndex);
      }
    }
    let advanced: AdvancedTheme = {
      ...advancedBase,
      css,
      motion: advancedBase.motion,
      ...(assets.length ? { assets } : {}),
    };
    if (/data:image\//i.test(css)) {
      try {
        advanced = (await materializeInlineThemeAssets(advanced)).advanced;
        css = advanced.css;
        assets = (advanced.assets ?? []).map((asset) => ({ ...asset }));
      } catch {
        /* keep the CSS when an inline image cannot be converted */
      }
    }

    const images: EditorImageFile[] = [];
    for (const [index, asset] of assets.entries()) {
      let blob: Blob | null = null;
      let mime =
        String(asset.mime ?? "")
          .split(";")[0]
          ?.trim()
          .toLowerCase() ?? "";
      let name = asset.name || `image-${index + 1}`;
      const record = asset.id
        ? await readThemeAsset(asset.id).catch(() => null)
        : null;
      if (record) {
        blob = record.blob;
        if (!IMAGE_MIME.has(mime)) {
          const recordMime =
            String(record.mime ?? "")
              .split(";")[0]
              ?.trim()
              .toLowerCase() ?? "";
          mime = IMAGE_MIME.has(recordMime) ? recordMime : blob.type;
        }
        if (!name) name = record.name;
      } else if (asset.url) {
        try {
          const response = await fetch(absoluteThemeUrl(asset.url));
          if (response.ok) {
            blob = await response.blob();
            if (!IMAGE_MIME.has(mime))
              mime =
                String(blob.type ?? "").split(";")[0]?.trim().toLowerCase() ??
                "";
          }
        } catch {
          /* keep missing and fail below */
        }
      }
      if (!blob || !IMAGE_MIME.has(mime))
        throw new Error(`Asset de imagem indisponível no índice ${index}.`);
      images.push({
        index,
        assetId: asset.id || undefined,
        name: name.slice(0, 160),
        mime,
        size: blob.size,
        dataBase64: await blobToBase64(blob),
      });
    }

    const pack = findPackIn(state, theme.soundPackId ?? null);
    const sounds: EditorSoundFile[] = [];
    const soundDefaults: EditorSoundFile[] = [];
    for (const slot of SOUND_SLOTS) {
      const fallbackSource =
        BUILTIN_SOUND_PACK.slots[slot] ?? { kind: "builtin" as const, file: "connect.wav" };
      const defaultSource = pack?.slots[slot] ?? fallbackSource;
      const override = theme.soundOverrides?.[slot];
      let defaultResolved: { blob: Blob; mime: string; name: string };
      try {
        defaultResolved = await resolveSoundBlob(defaultSource);
      } catch {
        defaultResolved = await resolveSoundBlob(fallbackSource);
      }
      const defaultName = soundFileName(
        slot,
        defaultResolved.mime,
        defaultResolved.name,
      );
      const defaultData = await blobToBase64(defaultResolved.blob);
      soundDefaults.push({
        slot,
        kind: "default",
        name: defaultName,
        mime: defaultResolved.mime,
        size: defaultResolved.blob.size,
        dataBase64: defaultData,
      });

      const effective = override ?? defaultSource;
      let resolved: { blob: Blob; mime: string; name: string };
      let resolvedData: string;
      if (!override) {
        resolved = defaultResolved;
        resolvedData = defaultData;
      } else {
        try {
          resolved = await resolveSoundBlob(effective);
          resolvedData = await blobToBase64(resolved.blob);
        } catch {
          resolved = defaultResolved;
          resolvedData = defaultData;
        }
      }
      const customAssetId =
        override && effective.kind === "asset" ? effective.assetId : undefined;
      const kind: "default" | "custom" = override ? "custom" : "default";
      const fileName = soundFileName(slot, resolved.mime, resolved.name);
      sounds.push({
        slot,
        kind,
        ...(kind === "custom" && customAssetId
          ? { assetId: customAssetId }
          : {}),
        name: fileName,
        mime: resolved.mime,
        size: resolved.blob.size,
        dataBase64: resolvedData,
      });
    }

    return {
      themeId: theme.id,
      name: theme.name,
      motion: advanced.motion,
      ...(advanced.profile ? { profile: advanced.profile } : {}),
      ...(advanced.colorway ? { colorway: advanced.colorway } : {}),
      revision: 1,
      css: advanced.css,
      images,
      sounds,
      soundDefaults,
    };
  };

  const applyEditorPayload = async (
    themeId: string,
    payload: EditorThemePayload,
    persist: boolean,
  ): Promise<EditorApplyResult> => {
    const current = get().themes.find((theme) => theme.id === themeId);
    if (!current)
      return { ok: false, code: "not-found", error: "Tema não encontrado." };
    const createdAssetIds: string[] = [];
    try {
      const images = [...(payload.images ?? [])].sort(
        (a, b) => (Number(a.index) || 0) - (Number(b.index) || 0),
      );
      if (images.length > 128) throw new Error("asset");
      const resolvedAssets: AdvancedThemeAsset[] = [];
      const imageAssetIds: string[] = [];
      for (const [position, image] of images.entries()) {
        const rawMime = String(image.mime ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
        const mime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
        if (!IMAGE_MIME.has(mime)) throw new Error("asset");
        const name = String(image.name || `image-${position + 1}`)
          .replace(/[\u0000-\u001f\u007f]/g, "")
          .trim()
          .slice(0, 160) || `image-${position + 1}`;
        let id = String(image.assetId ?? "").trim();
        const existing = id
          ? await readThemeAsset(id).catch(() => null)
          : null;
        let size = Number(image.size);
        if (!existing) {
          const bytes = image.dataBase64
            ? base64ToBytes(image.dataBase64)
            : null;
          if (!bytes || !bytes.length) throw new Error("asset");
          const limit = mime === "image/gif" ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
          if (bytes.length > limit) throw new Error("asset");
          size = bytes.length;
          const blob = new Blob([bytes as BlobPart], { type: mime });
          id = await saveThemeAsset(blob, { name, mime });
          createdAssetIds.push(id);
        } else if (!Number.isFinite(size) || size < 0) {
          size = existing.size;
        }
        imageAssetIds.push(id);
        resolvedAssets.push({
          id,
          name,
          mime,
          size: Number.isFinite(size) && size >= 0 ? size : undefined,
        });
      }

      const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {
        ...(current.soundOverrides ?? {}),
      };
      const soundAssetIds: Record<string, string> = {};
      for (const sound of payload.sounds ?? []) {
        const slot = sound.slot;
        if (!SOUND_SLOTS.includes(slot)) continue;
        if (sound.kind === "default") {
          delete soundOverrides[slot];
          continue;
        }
        const rawMime = String(sound.mime ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
        if (!AUDIO_MIME.has(rawMime)) throw new Error("sound");
        let id = String(sound.assetId ?? "").trim();
        const existing = id
          ? await readThemeAsset(id).catch(() => null)
          : null;
        if (!existing) {
          const bytes = sound.dataBase64
            ? base64ToBytes(sound.dataBase64)
            : null;
          if (!bytes || !bytes.length) throw new Error("sound");
          if (bytes.length > MAX_SOUND_BYTES) throw new Error("sound");
          const name =
            String(sound.name || `${slot}.mp3`)
              .replace(/[\u0000-\u001f\u007f]/g, "")
              .trim()
              .slice(0, 160) || `${slot}.mp3`;
          const blob = new Blob([bytes as BlobPart], { type: rawMime });
          id = await saveThemeAsset(blob, { name, mime: rawMime });
          createdAssetIds.push(id);
        }
        soundOverrides[slot] = { kind: "asset", assetId: id };
        soundAssetIds[slot] = id;
      }

      const baseAdvanced = current.advanced;
      const nextAdvanced = normalizeAdvancedTheme({
        css: payload.css ?? "",
        motion: baseAdvanced?.motion ?? "fade",
        ...(baseAdvanced?.profile ? { profile: baseAdvanced.profile } : {}),
        ...(baseAdvanced?.colorway ? { colorway: baseAdvanced.colorway } : {}),
        ...(resolvedAssets.length ? { assets: resolvedAssets } : {}),
      });
      const nextTheme: Theme = {
        ...current,
        advanced: nextAdvanced,
        soundOverrides,
      };
      const state = get();
      const accountLink = state.accountLinks[themeId];
      set({
        themes: state.themes.map((theme) =>
          theme.id === themeId ? nextTheme : theme,
        ),
        ...(accountLink
          ? {
              accountLinks: {
                ...state.accountLinks,
                [themeId]: { ...accountLink, state: "dirty" as const },
              },
            }
          : {}),
      });
      if (state.activeId === themeId) applySounds();
      if (persist) {
        await saveDevice(get());
        await savePreferences(get());
        await pruneLocalAssets(get());
      }
      return { ok: true, imageAssetIds, soundAssetIds };
    } catch (error) {
      for (const id of createdAssetIds)
        await deleteThemeAsset(id).catch(() => undefined);
      const reason = String((error as Error)?.message ?? error);
      const diagnostics =
        error instanceof ThemeCssError ? error.diagnostics : undefined;
      return {
        ok: false,
        code:
          reason === "asset"
            ? "invalid-asset"
            : reason === "sound"
              ? "invalid-sound"
              : reason === "css"
                ? "invalid-css"
                : "error",
        error: reason,
        ...(reason === "css" && diagnostics?.length ? { diagnostics } : {}),
      };
    }
  };

  return {
    ready: false,
    themes: [],
    packs: [],
    accountThemes: [],
    serverThemes: [],
    serverPacks: [],
    officialThemes: [],
    officialPacks: [],
    officialRevision: 0,
    officialBusy: false,
    officialError: null,
    serverUrl: null,
    serverCache: {},
    activeId: DEFAULT_THEME_ID,
    selectedPackId: null,
    dismissedForced: [],
    baselineId: null,
    forced: null,
    pendingDeletes: [],
    accountLinks: {},
    ownerId: null,
    scope: "local",
    accountBusy: false,
    accountError: null,

    allThemes: () => [
      ...get().themes,
      ...get().accountThemes,
      ...get().serverThemes,
      ...get().officialThemes,
      ...BUILTIN_THEMES,
    ],

    allPacks: () => [
      ...get().packs,
      ...get().serverPacks,
      ...get().officialPacks,
      BUILTIN_SOUND_PACK,
    ],

    syncAccount: async () => {
      const profile = useCall.getState().profile;
      if (!profile?.id || !signalingChannel().token) {
        set({ accountError: "Sign in to use account themes." });
        return;
      }
      set({ accountBusy: true, accountError: null });
      try {
        const baseUrl = serverHttpAddress();
        const remaining = [];
        for (const pending of get().pendingDeletes) {
          if (pending.serverUrl && pending.serverUrl !== baseUrl) {
            remaining.push(pending);
            continue;
          }
          try {
            await deleteAccountTheme(pending.remoteId);
          } catch {
            remaining.push(pending);
          }
        }
        set({ pendingDeletes: remaining });
        const remote = await listAccountThemes();
        const cachedThemes = get().accountThemes;
        const themes: Theme[] = [];
        for (const item of remote) {
          const existing =
            cachedThemes.find((theme) => theme.sync?.remoteId === item.id) ??
            null;
          let background = item.background;
          if (background.kind === "media" && background.url) {
            const cached = existing?.background;
            if (
              cached?.kind === "media" &&
              cached.assetId?.startsWith(ACCOUNT_ASSET_PREFIX)
            ) {
              background = cached;
            } else {
              try {
                const blob = await downloadAccountAsset(background.url);
                const assetId = await saveAccountThemeAsset(blob, {
                  name: `${item.name}-background`,
                  mime: blob.type || background.mime,
                });
                background = {
                  kind: "media",
                  assetId,
                  mime: blob.type || background.mime,
                };
              } catch {
                /* keep the remote URL when the download fails */
              }
            }
          }
          const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {};
          for (const [slot, source] of Object.entries(
            item.soundOverrides ?? {},
          )) {
            const cached =
              existing?.soundOverrides?.[slot as SoundSlot] ?? null;
            if (
              cached?.kind === "asset" &&
              cached.assetId.startsWith("account-cache:")
            ) {
              soundOverrides[slot as SoundSlot] = cached;
              continue;
            }
            if (source.kind === "url") {
              try {
                const blob = await downloadAccountAsset(source.url);
                const assetId = await saveAccountThemeAsset(blob, {
                  name: `${item.name}-${slot}`,
                  mime: blob.type || "audio/mpeg",
                });
                soundOverrides[slot as SoundSlot] = { kind: "asset", assetId };
              } catch {
                soundOverrides[slot as SoundSlot] = source;
              }
            } else {
              soundOverrides[slot as SoundSlot] = source;
            }
          }
          let advanced = item.advanced;
          if (advanced?.assets?.length) {
            const previousAssets = existing?.advanced?.assets ?? [];
            const cachedAssets: AdvancedThemeAsset[] = [];
            for (const [index, asset] of advanced.assets.entries()) {
              let next: AdvancedThemeAsset = { ...asset };
              const cached = previousAssets[index];
              if (
                cached?.id?.startsWith(ACCOUNT_ASSET_PREFIX) &&
                cached.url === asset.url &&
                cached.mime === asset.mime
              ) {
                next = { ...next, id: cached.id };
              } else if (asset.url) {
                try {
                  const blob = await downloadAccountAsset(asset.url);
                  const id = await saveAccountThemeAsset(blob, {
                    name: asset.name || `${item.name}-asset-${index}`,
                    mime: asset.mime || blob.type,
                  });
                  next = { ...next, id };
                } catch {
                  /* keep the remote URL when the download fails */
                }
              }
              cachedAssets.push(next);
            }
            advanced = { ...advanced, assets: cachedAssets };
          }
          themes.push({
            ...item,
            origin: "account",
            background,
            ...(advanced ? { advanced } : {}),
            soundOverrides,
            sync: {
              state: "downloaded",
              remoteId: item.id,
              serverUrl: serverHttpAddress(),
              accountId: profile.id ?? undefined,
              version: item.sync?.version,
              downloadedAt: Date.now(),
            },
          });
        }
        const remoteIds = new Set(remote.map((theme) => theme.id));
        const accountLinks = { ...get().accountLinks };
        for (const [localId, link] of Object.entries(accountLinks)) {
          if (!remoteIds.has(link.remoteId)) delete accountLinks[localId];
          else accountLinks[localId] = { ...link, state: "synced" };
        }
        set({ accountThemes: themes, accountLinks });
        await savePreferences(get());
        if (get().activeId) applySounds();
        await pruneLocalAssets(get());
      } catch (error) {
        set({ accountError: String((error as Error)?.message ?? error) });
      } finally {
        set({ accountBusy: false });
      }
    },

    uploadTheme: async (id) => {
      const profile = useCall.getState().profile;
      if (!profile?.id || !signalingChannel().token)
        throw new Error("Sign in to save themes to your account.");
      const state = get();
      const theme = state.themes.find((item) => item.id === id);
      if (!theme) throw new Error("Theme not found.");
      set({ accountBusy: true, accountError: null });
      try {
        const metadata: Theme = {
          ...theme,
          background:
            theme.background.kind === "media"
              ? { kind: "media", mime: theme.background.mime }
              : theme.background,
          soundOverrides: Object.fromEntries(
            Object.entries(theme.soundOverrides ?? {}).filter(
              ([, source]) => source.kind !== "asset",
            ),
          ),
        };
        const link = state.accountLinks[id];
        const remote = link?.remoteId
          ? await updateAccountTheme(link.remoteId, metadata)
          : await createAccountTheme(metadata);
        const remoteId = remote.id;
        const previous = get().accountThemes.find(
          (item) => item.sync?.remoteId === remoteId,
        );
        let background: ThemeBackground = remote.background;
        let uploadedBackground = false;
        if (theme.background.kind === "media" && theme.background.assetId) {
          const asset = await readThemeAsset(theme.background.assetId);
          if (asset) {
            const saved = await uploadAccountAsset(
              remoteId,
              "background",
              null,
              asset.blob,
              asset.mime,
            );
            const cached = await cacheAccountAsset(
              asset.blob,
              saved,
              `${theme.name}-background`,
            );
            background = { kind: "media", ...cached };
            uploadedBackground = true;
          }
        }
        if (
          !uploadedBackground &&
          previous?.background.kind === "media" &&
          previous.background.assetId?.startsWith(ACCOUNT_ASSET_PREFIX)
        )
          background = previous.background;

        const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {
          ...(remote.soundOverrides ?? {}),
        };
        for (const slot of SOUND_SLOTS) {
          const source = theme.soundOverrides?.[slot];
          if (source?.kind === "asset") {
            const asset = await readThemeAsset(source.assetId);
            if (!asset) continue;
            const saved = await uploadAccountAsset(
              remoteId,
              "sound",
              slot,
              asset.blob,
              asset.mime,
            );
            const cached = await cacheAccountAsset(
              asset.blob,
              saved,
              `${theme.name}-${slot}`,
            );
            soundOverrides[slot] = cached.assetId
              ? { kind: "asset", assetId: cached.assetId }
              : { kind: "url", url: cached.url! };
          } else if (!source) {
            const cached = previous?.soundOverrides?.[slot];
            if (
              cached?.kind === "asset" &&
              cached.assetId.startsWith(ACCOUNT_ASSET_PREFIX)
            )
              soundOverrides[slot] = cached;
          }
        }

        let advanced = remote.advanced ?? theme.advanced;
        if (theme.advanced?.assets?.length) {
          const cachedAssets: AdvancedThemeAsset[] = [];
          for (const [index, asset] of theme.advanced.assets.entries()) {
            let next: AdvancedThemeAsset = { ...asset };
            const local = await readThemeAsset(asset.id);
            if (local) {
              const saved = await uploadAccountAsset(
                remoteId,
                "advanced",
                String(index),
                local.blob,
                local.mime || asset.mime,
              );
              const cached = await cacheAccountAsset(
                local.blob,
                saved,
                asset.name || `${theme.name}-asset-${index}`,
              );
              next = {
                ...next,
                id: cached.assetId ?? asset.id,
                mime: cached.mime,
                ...(saved.url ? { url: saved.url } : {}),
              };
            }
            cachedAssets.push(next);
          }
          advanced = { ...(advanced ?? theme.advanced), assets: cachedAssets };
        }

        const accountLinks = {
          ...get().accountLinks,
          [id]: {
            localId: id,
            remoteId,
            serverUrl: serverHttpAddress(),
            state: "synced" as const,
            version: Date.now(),
          },
        };
        const accountThemes = [
          {
            ...remote,
            origin: "account" as const,
            background,
            ...(advanced ? { advanced } : {}),
            soundOverrides,
            sync: {
              state: "downloaded" as const,
              remoteId,
              serverUrl: serverHttpAddress(),
              accountId: profile.id ?? undefined,
              version: Date.now(),
              downloadedAt: Date.now(),
            },
          },
          ...get().accountThemes.filter(
            (item) => item.sync?.remoteId !== remoteId && item.id !== remoteId,
          ),
        ];
        set({ accountLinks, accountThemes });
        await savePreferences(get());
      } catch (error) {
        set({ accountError: String((error as Error)?.message ?? error) });
        throw error;
      } finally {
        set({ accountBusy: false });
      }
    },

    moveThemeToAccount: async (id) => {
      await get().uploadTheme(id);
      await get().deleteTheme(id);
    },

    copyAccountThemeToDevice: async (id) => {
      const source = get().accountThemes.find((item) => item.id === id);
      if (!source) return null;
      return copyToDevice(source);
    },

    moveAccountThemeToDevice: async (id) => {
      const copy = await get().copyAccountThemeToDevice(id);
      if (copy) await get().removeThemeFromAccount(id);
      return copy;
    },

    removeThemeFromAccount: async (id) => {
      const state = get();
      const link = state.accountLinks[id];
      const accountTheme = state.accountThemes.find(
        (item) => item.id === id || item.sync?.remoteId === id,
      );
      const remoteId = link?.remoteId ?? accountTheme?.sync?.remoteId;
      if (!remoteId) return;
      set({ accountBusy: true, accountError: null });
      try {
        await deleteAccountTheme(remoteId);
        const accountLinks = { ...get().accountLinks };
        delete accountLinks[id];
        for (const [localId, item] of Object.entries(accountLinks))
          if (item.remoteId === remoteId) delete accountLinks[localId];
        set({
          accountLinks,
          accountThemes: get().accountThemes.filter(
            (item) => item.sync?.remoteId !== remoteId,
          ),
        });
        await savePreferences(get());
      } catch (error) {
        set({ accountError: String((error as Error)?.message ?? error) });
        throw error;
      } finally {
        set({ accountBusy: false });
      }
    },

    publishTheme: async (id, forced) => {
      const bridge = await hostThemeBridge();
      if (!bridge)
        throw new Error("Publishing is only available on the host's local server.");
      const theme = get().themes.find((item) => item.id === id);
      if (!theme) throw new Error("Theme not found.");
      const background =
        theme.background.kind === "media" && theme.background.assetId
          ? await readThemeAsset(theme.background.assetId)
          : null;
      const sounds: Record<string, { bytes: Uint8Array; mime: string; name: string }> = {};
      for (const [slot, source] of Object.entries(theme.soundOverrides ?? {})) {
        if (source.kind !== "asset") continue;
        const asset = await readThemeAsset(source.assetId);
        if (!asset) continue;
        sounds[slot] = {
          bytes: new Uint8Array(await asset.blob.arrayBuffer()),
          mime: asset.mime,
          name: asset.name,
        };
      }
      const advancedAssets: Record<
        string,
        { bytes: Uint8Array; mime: string; name: string }
      > = {};
      for (const [index, asset] of (theme.advanced?.assets ?? []).entries()) {
        if (!asset?.id) continue;
        const local = await readThemeAsset(asset.id);
        if (!local) continue;
        advancedAssets[String(index)] = {
          bytes: new Uint8Array(await local.blob.arrayBuffer()),
          mime: local.mime || asset.mime,
          name: asset.name || local.name,
        };
      }
      const result = await bridge.publish({
        publishedId: theme.publishedId,
        name: theme.name,
        forced,
        theme: {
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
          soundOverrides: Object.fromEntries(
            Object.entries(theme.soundOverrides ?? {}).filter(
              ([, source]) => source.kind !== "asset",
            ),
          ),
        },
        background: background
          ? {
              bytes: new Uint8Array(await background.blob.arrayBuffer()),
              mime: background.mime,
              name: background.name,
            }
          : null,
        sounds,
        advancedAssets,
      });
      if (result.error) throw new Error(result.error);
      const themes = get().themes.map((item) =>
        item.id === id
          ? { ...item, published: true, publishedId: result.id }
          : item,
      );
      set({ themes });
      await saveDevice(get());
      await savePreferences(get());
      await get().loadServerThemes();
    },

    unpublishTheme: async (id) => {
      const bridge = await hostThemeBridge();
      const theme = get().themes.find((item) => item.id === id);
      if (!bridge || !theme?.publishedId) return;
      const result = await bridge.unpublish(theme.publishedId);
      if (result.error) throw new Error(result.error);
      const themes = get().themes.map((item) =>
        item.id === id
          ? { ...item, published: false, publishedId: undefined }
          : item,
      );
      set({ themes });
      await saveDevice(get());
      await savePreferences(get());
      await get().loadServerThemes();
    },

    exportTheme: async (id) => {
      const theme = findThemeIn(get(), id);
      if (!theme) throw new Error("Theme not found.");
      return exportThemePackage(theme);
    },

    importTheme: async (file) => {
      const { theme } = await readThemePackage(file);
      const imported = { ...theme, id: newId("theme"), sync: undefined };
      const themes = [...get().themes, imported];
      set({ themes });
      await saveDevice(get());
      await savePreferences(get());
      await pruneLocalAssets(get());
      return imported;
    },

    buildEditorSnapshot: async (id) => {
      const theme = get().themes.find((item) => item.id === id);
      if (!theme) return null;
      return buildEditorSnapshotFor(theme);
    },

    previewEditorCss: (id, css) => {
      const state = get();
      const current = state.themes.find((theme) => theme.id === id);
      if (!current)
        return { ok: false, code: "not-found", error: "Tema não encontrado." };
      try {
        const base = current.advanced;
        const nextAdvanced = normalizeAdvancedTheme({
          css,
          motion: base?.motion ?? "fade",
          ...(base?.profile ? { profile: base.profile } : {}),
          ...(base?.colorway ? { colorway: base.colorway } : {}),
          ...(base?.assets?.length
            ? { assets: base.assets.map((asset) => ({ ...asset })) }
            : {}),
        });
        const nextTheme: Theme = { ...current, advanced: nextAdvanced };
        set({
          themes: state.themes.map((theme) =>
            theme.id === id ? nextTheme : theme,
          ),
        });
        if (state.activeId === id)
          void applyAdvancedTheme(nextTheme).then(() => publishShellRetro());
        return { ok: true };
      } catch (failure) {
        const diagnostics =
          failure instanceof ThemeCssError ? failure.diagnostics : undefined;
        return {
          ok: false,
          code: "invalid-css",
          error: "CSS inválido.",
          ...(diagnostics?.length ? { diagnostics } : {}),
        };
      }
    },

    syncEditorPreview: (id, css) => {
      get().previewEditorCss(id, css);
    },

    syncLocalLibrary: async () => {
      const loaded = await getDeviceThemeLibrary().loadLibrary();
      const themes = loaded.themes.map(upgradeLegacyGeneratedThemeCss);
      const state = get();
      const hasActive = Boolean(
        findThemeIn({ ...state, themes }, state.activeId),
      );
      set({
        themes,
        packs: loaded.packs,
        ...(loaded.officialThemes
          ? { officialThemes: loaded.officialThemes }
          : {}),
        ...(loaded.officialPacks ? { officialPacks: loaded.officialPacks } : {}),
        ...(typeof loaded.officialRevision === "number"
          ? { officialRevision: loaded.officialRevision }
          : {}),
        ...(hasActive ? {} : { activeId: DEFAULT_THEME_ID }),
      });
      if (!hasActive) void savePreferences(get());
      applySounds();
    },

    stageEditorTheme: (id, payload) =>
      applyEditorPayload(id, payload, false),

    commitEditorTheme: (id, payload) =>
      applyEditorPayload(id, payload, true),

    restoreEditorTheme: async (baseTheme) => {
      const state = get();
      if (!state.themes.some((theme) => theme.id === baseTheme.id)) return;
      set({
        themes: state.themes.map((theme) =>
          theme.id === baseTheme.id ? baseTheme : theme,
        ),
      });
      if (state.activeId === baseTheme.id) applySounds();
      await saveDevice(get());
      await pruneLocalAssets(get());
    },

    createEditorTheme: async (request) => {
      if (!request || typeof request !== "object")
        throw new Error("unknown-request");
      if (request.kind === "new") {
        const name =
          String(request.name ?? "")
            .trim()
            .slice(0, 48) || "Novo tema";
        const baseThemeId = String(request.baseThemeId ?? "").trim();
        if (baseThemeId) {
          const source = findThemeIn(get(), baseThemeId);
          if (!source) throw new Error("base-not-found");
          const copy = await get().duplicateTheme(source.id, name);
          if (!copy) throw new Error("base-not-found");
          return copy;
        }
        return get().saveAdvancedTheme(
          { name, advanced: { css: "", motion: "fade" } },
          {},
        );
      }
      if (request.kind === "predefined") {
        const presetId = String(request.presetId ?? "");
        const source = BUILTIN_THEMES.find((theme) => theme.id === presetId);
        if (!source) throw new Error("preset-not-found");
        const copy = await get().duplicateTheme(source.id);
        if (!copy) throw new Error("preset-not-found");
        return copy;
      }
      if (request.kind === "duplicate") {
        const sourceId = String(request.sourceThemeId ?? "");
        if (!get().themes.some((theme) => theme.id === sourceId))
          throw new Error("theme-not-found");
        const copy = await get().duplicateTheme(sourceId);
        if (!copy) throw new Error("theme-not-found");
        return copy;
      }
      throw new Error("unknown-request");
    },

    load: async () => {
      const library = getDeviceThemeLibrary();
      await migrateDeviceLibrary(library);
      // Merge the old single-server cache into the device cache once.
      resolveServerCache(loadThemeState(themeStorageKey(null)));
      const loaded = await library.loadLibrary();
      const themes = loaded.themes.map(upgradeLegacyGeneratedThemeCss);
      const upgraded = themes.some((theme, index) => theme !== loaded.themes[index]);
      const device = upgraded ? { ...loaded, themes } : loaded;
      const scope = currentServerScope();
      const ownerId = useCall.getState().profile?.id ?? null;
      const prefs =
        (await migrateLegacyPreferences(
          library,
          ownerId,
          preferencesScope(scope, ownerId),
        )) ?? defaultPreferences();
      const cache = await library.loadPreferences<AccountThemeCache>(
        accountCacheScope(scope, ownerId),
      );
      applyLibrary(device, prefs, cache?.themes ?? [], scope, ownerId);
      if (upgraded) await saveDevice(get());
      await pruneLocalAssets(get());
    },

    setOwner: async (ownerId) => {
      const scope = currentServerScope();
      if (get().ownerId === ownerId && get().scope === scope) return;
      if (!get().ready) {
        await get().load();
        if (get().ownerId === ownerId && get().scope === scope) return;
      }
      const current = get();
      await savePreferences(current);
      const library = getDeviceThemeLibrary();
      const device: DeviceThemeLibraryState = {
        version: 1,
        themes: current.themes,
        packs: current.packs,
      };
      const prefs =
        (await migrateLegacyPreferences(
          library,
          ownerId,
          preferencesScope(scope, ownerId),
        )) ?? defaultPreferences();
      const cache = await library.loadPreferences<AccountThemeCache>(
        accountCacheScope(scope, ownerId),
      );
      applyLibrary(device, prefs, cache?.themes ?? [], scope, ownerId);
      await pruneLocalAssets(get());
    },

    applyTheme: (id) => {
      const theme = findThemeIn(get(), id);
      if (!theme) return;
      if (get().forced && get().forced?.themeId !== id) {
        set({
          dismissedForced: [
            ...get().dismissedForced,
            get().forced!.key,
          ].slice(-80),
          forced: null,
        });
      }
      set({ activeId: id });
      applySounds();
      void savePreferences(get());
    },

    saveAdvancedTheme: async ({ id, name, advanced }, sounds) => {
      const materialized = await materializeInlineThemeAssets(advanced);
      try {
        const config = normalizeAdvancedTheme(materialized.advanced);
        const title = name.trim();
        if (!title) throw new Error("nameRequired");
        for (const slot of SOUND_SLOTS) {
          const file = sounds[slot];
          if (!file) continue;
          const failure = validateSound(file);
          if (failure) throw new Error(failure);
        }

        const changes: Partial<Record<SoundSlot, SoundSource | null>> = {};
        for (const slot of SOUND_SLOTS) {
          const file = sounds[slot];
          if (file !== undefined)
            changes[slot] = file ? await fileToSource(file) : null;
        }

        const state = get();
        const existing = state.themes.find((theme) => theme.id === id);
        if (id && !existing) throw new Error("Theme not found.");
        const soundOverrides = { ...existing?.soundOverrides };
        for (const slot of SOUND_SLOTS) {
          const source = changes[slot];
          if (source === null) delete soundOverrides[slot];
          else if (source) soundOverrides[slot] = source;
        }
        const theme: Theme = {
          ...(existing ?? BUILTIN_THEMES[0]!),
          id: existing?.id ?? newId("theme"),
          name: title,
          origin: "device",
          advanced: config,
          soundOverrides,
        };
        const link = state.accountLinks[theme.id];
        set({
          themes: existing
            ? state.themes.map((item) => (item.id === theme.id ? theme : item))
            : [...state.themes, theme],
          accountLinks: link
            ? { ...state.accountLinks, [theme.id]: { ...link, state: "dirty" } }
            : state.accountLinks,
        });
        if (get().activeId === theme.id) applySounds();
        await saveDevice(get());
        if (link) await savePreferences(get());
        await pruneLocalAssets(get());
        return theme;
      } catch (error) {
        for (const assetId of materialized.createdIds)
          await deleteThemeAsset(assetId).catch(() => undefined);
        throw error;
      }
    },

    saveTheme: async (draft, files = {}) => {
      const state = get();
      const id = draft.id ?? newId("theme");
      const existing = state.themes.find((theme) => theme.id === id);
      const hostBridge = await hostThemeBridge();
      const wantsPublished = hostBridge
        ? Boolean(draft.published ?? existing?.published ?? false)
        : Boolean(existing?.published);
      let backgroundAssetId: string | undefined;
      if (files.background) {
        backgroundAssetId = await saveThemeAsset(files.background, {
          name: files.background.name,
          mime: files.background.type,
        });
      }
      const background = themeFromBackground(draft, existing, backgroundAssetId);
      if (background.kind === "media" && backgroundAssetId)
        background.mime = files.background?.type || "image/*";

      const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {
        ...(existing?.soundOverrides ?? {}),
        ...draft.soundOverrides,
      };
      for (const [slot, file] of Object.entries(files.sounds ?? {})) {
        if (file === null) delete soundOverrides[slot as SoundSlot];
        else if (file) soundOverrides[slot as SoundSlot] = await fileToSource(file);
      }

      const theme: Theme = {
        id,
        name: draft.name.trim() || "Untitled theme",
        origin: "device",
        background,
        overlay: Math.max(0, Math.min(80, draft.overlay)),
        blur: Math.max(0, Math.min(24, draft.blur)),
        fit: draft.fit,
        position: draft.position,
        palette: draft.palette,
        advanced: existing?.advanced,
        soundPackId: draft.soundPackId,
        soundOverrides,
        published: wantsPublished,
        publishedId: existing?.publishedId,
      };
      const themes = existing
        ? state.themes.map((item) => (item.id === id ? theme : item))
        : [...state.themes, theme];
      const accountLinks = state.accountLinks[id]
        ? {
            ...state.accountLinks,
            [id]: { ...state.accountLinks[id]!, state: "dirty" as const },
          }
        : state.accountLinks;
      set({ themes, accountLinks });
      if (get().activeId === id) applySounds();
      await saveDevice(get());
      await savePreferences(get());
      await pruneLocalAssets(get());
      if (hostBridge) {
        if (wantsPublished) {
          const published = get().serverThemes.find(
            (item) => item.id === existing?.publishedId,
          );
          await get().publishTheme(id, Boolean(published?.forced));
        } else if (existing?.publishedId) {
          await get().unpublishTheme(id);
        }
      }
      return get().themes.find((item) => item.id === id) ?? theme;
    },

    renameTheme: async (id, name) => {
      const state = get();
      const existing = state.themes.find((theme) => theme.id === id);
      if (!existing) throw new Error("theme-not-found");
      const title = String(name ?? "").trim().slice(0, 48);
      if (!title) throw new Error("nameRequired");
      if (title === existing.name) return existing;
      const theme: Theme = { ...existing, name: title };
      const link = state.accountLinks[id];
      set({
        themes: state.themes.map((item) =>
          item.id === id ? theme : item,
        ),
        ...(link
          ? {
              accountLinks: {
                ...state.accountLinks,
                [id]: { ...link, state: "dirty" as const },
              },
            }
          : {}),
      });
      await saveDevice(get());
      if (link) await savePreferences(get());
      return theme;
    },

    deleteTheme: async (id) => {
      const state = get();
      const themes = state.themes.filter((theme) => theme.id !== id);
      const accountLinks = { ...state.accountLinks };
      delete accountLinks[id];
      const wasActive = state.activeId === id;
      const forced = state.forced?.themeId === id ? null : state.forced;
      set({
        themes,
        accountLinks,
        ...(wasActive
          ? {
              activeId:
                forced?.baselineId || state.baselineId || DEFAULT_THEME_ID,
              baselineId: null,
            }
          : {}),
        ...(forced !== state.forced ? { forced } : {}),
      });
      await saveDevice(get());
      await savePreferences(get());
      if (wasActive) applySounds();
      await pruneLocalAssets(get());
    },

    duplicateTheme: async (id, name) => {
      const source = findThemeIn(get(), id);
      if (!source) return null;
      const title =
        String(name ?? "")
          .trim()
          .slice(0, 48) || `${source.name} copy`;
      return copyToDevice(source, title);
    },

    saveSoundPack: async (draft, files = {}) => {
      const state = get();
      const id = draft.id ?? newId("pack");
      const existing = state.packs.find((pack) => pack.id === id);
      const slots: Partial<Record<SoundSlot, SoundSource>> = {
        ...(existing?.slots ?? {}),
        ...draft.slots,
      };
      for (const [slot, file] of Object.entries(files.sounds ?? {})) {
        if (file === null) delete slots[slot as SoundSlot];
        else if (file) slots[slot as SoundSlot] = await fileToSource(file);
      }
      const pack: SoundPack = {
        id,
        name: draft.name.trim() || "Untitled pack",
        origin: "device",
        slots,
      };
      const packs = existing
        ? state.packs.map((item) => (item.id === id ? pack : item))
        : [...state.packs, pack];
      set({ packs });
      if (get().selectedPackId === id) applySounds();
      await saveDevice(get());
      await savePreferences(get());
      await pruneLocalAssets(get());
      return pack;
    },

    deleteSoundPack: async (id) => {
      const packs = get().packs.filter((pack) => pack.id !== id);
      const selectedPackId =
        get().selectedPackId === id ? null : get().selectedPackId;
      set({ packs, selectedPackId });
      await saveDevice(get());
      await savePreferences(get());
      applySounds();
      await pruneLocalAssets(get());
    },

    selectSoundPack: (id) => {
      set({ selectedPackId: id });
      void savePreferences(get());
      applySounds();
    },

    loadServerThemes: async (serverUrl) => {
      const target = serverUrl ?? serverHttpAddress();
      const state = get();
      if (state.serverUrl && state.serverUrl !== target) restoreBaseline();
      const cached = state.serverCache[target] ?? null;
      let sameHost = false;
      try {
        sameHost =
          Boolean(state.serverUrl) &&
          new URL(state.serverUrl!).hostname === new URL(target).hostname;
      } catch {
        /* keep the cache */
      }
      // The embedded server picks a new port when 8081 is busy. The address
      // changes, but it is the same local host and the theme ids are stable.
      // Keep the previous themes until the new payload arrives instead of
      // falling back to the default theme in the meantime.
      const keepThemes = cached?.themes ?? (sameHost ? state.serverThemes : []);
      const keepPacks = cached?.packs ?? (sameHost ? state.serverPacks : []);
      set({
        serverUrl: target,
        serverThemes: keepThemes,
        serverPacks: keepPacks,
      });
      // Use the cache of this exact server immediately. A theme from another
      // address must never be shown while the new server is answering.
      if (cached || sameHost) {
        if (findThemeIn(get(), get().activeId)) {
          applySounds();
          void savePreferences(get());
        } else {
          const fallback =
            get().baselineId || get().forced?.baselineId || DEFAULT_THEME_ID;
          set({ activeId: fallback, forced: null, baselineId: null });
          applySounds();
          void savePreferences(get());
        }
      } else if (!findThemeIn(get(), get().activeId)) {
        const fallback =
          get().baselineId || get().forced?.baselineId || DEFAULT_THEME_ID;
        set({ activeId: fallback, forced: null, baselineId: null });
        applySounds();
        void savePreferences(get());
      }
      try {
        const response = await fetch(`${target}/api/themes`, {
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = (await response.json()) as ServerPayload;
        const themes = (payload.themes ?? []).map((theme) => ({
          ...theme,
          origin:
            theme.origin === "local-host"
              ? ("local-host" as const)
              : ("server-event" as const),
        }));
        const packs = (payload.packs ?? []).map((pack) => ({
          ...pack,
          origin: "server" as const,
        }));
        const serverCache = {
          ...get().serverCache,
          [target]: { themes, packs, savedAt: Date.now() },
        };
        set({ serverThemes: themes, serverPacks: packs, serverCache });
        saveServerCache(serverCache);
        void savePreferences(get());
        const now = Date.now();
        const forcedTheme = themes.find(
          (theme) =>
            theme.id === payload.forced &&
            (!theme.startsAt || theme.startsAt <= now) &&
            (!theme.endsAt || theme.endsAt >= now),
        );
        if (forcedTheme) applyForced(forcedTheme, target);
        else if (get().forced) restoreBaseline();
        else if (findThemeIn(get(), get().activeId)) {
          applySounds();
          void savePreferences(get());
        } else {
          const fallback =
            get().baselineId || get().forced?.baselineId || DEFAULT_THEME_ID;
          set({ activeId: fallback, forced: null, baselineId: null });
          applySounds();
          void savePreferences(get());
        }
      } catch {
        // Offline: the cache for this address (if any) stays active.
      }
    },

    loadOfficialThemes: async (force = false) => {
      if (get().officialBusy) return;
      if (!force && get().officialThemes.length > 0) return;
      set({ officialBusy: true, officialError: null });
      try {
        const catalog = await fetchOfficialCatalog();
        set({
          officialThemes: catalog.themes,
          officialPacks: catalog.packs,
          officialRevision: catalog.revision,
          officialBusy: false,
        });
        await saveDevice(get());
        if (findThemeIn(get(), get().activeId)) applySounds();
      } catch (error) {
        set({
          officialBusy: false,
          officialError: String((error as Error)?.message ?? error),
        });
      }
    },

    duplicateOfficialPack: async (id) => {
      const source = get().officialPacks.find((pack) => pack.id === id);
      if (!source) return null;
      return get().saveSoundPack({
        name: `${source.name} copy`,
        slots: source.slots,
      });
    },

    leaveServer: () => {
      restoreBaseline();
      set({ serverThemes: [], serverPacks: [], serverUrl: null });
      void savePreferences(get());
    },

    dismissForced: () => {
      const forced = get().forced;
      if (!forced) return;
      set({
        dismissedForced: [...get().dismissedForced, forced.key].slice(-80),
      });
      restoreBaseline();
      void savePreferences(get());
    },
  };
});

/** Resolve a media background to a usable URL (blob for local assets). */
export { readThemeAsset };
