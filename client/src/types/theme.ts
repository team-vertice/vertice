export type ThemeBackground =
  | { kind: "solid"; color: string }
  | { kind: "gradient"; from: string; to: string; angle: number }
  | { kind: "media"; assetId?: string; url?: string; mime: string };

export type SoundSlot =
  | "join"
  | "move"
  | "leave"
  | "micOn"
  | "micOff"
  | "deafenOn"
  | "deafenOff"
  | "screen"
  | "shake"
  | "notification";

export type SoundSource =
  | { kind: "builtin"; file: string }
  | { kind: "asset"; assetId: string }
  | { kind: "url"; url: string };

export type ThemeOrigin =
  | "builtin"
  | "server-event"
  | "local-host"
  | "account"
  | "official"
  | "device";

export type ThemeSyncState =
  | "local"
  | "synced"
  | "downloaded"
  | "dirty"
  | "pending-delete";

export interface ThemeSync {
  state: ThemeSyncState;
  serverUrl?: string;
  accountId?: string;
  remoteId?: string;
  version?: number;
  downloadedAt?: number;
}

export interface ThemePalette {
  accent: string;
  canvas: string;
  panel: string;
  panelSoft: string;
  ink: string;
  /** Text used on light surfaces; falls back to a contrast choice. */
  inkLight?: string;
  muted: string;
  danger: string;
  warning: string;
  /** Presence dots. Fall back to accent/warning/danger/muted. */
  online?: string;
  away?: string;
  busy?: string;
  offline?: string;
  /** Initial-avatar colors, in rotation. */
  avatarA?: string;
  avatarB?: string;
  avatarC?: string;
  avatarD?: string;
  /** Bot/APP badge accent. */
  bot?: string;
  /** Chat mention color (the pill background is derived from it). */
  mention?: string;
  /** Raw links inside messages. */
  link?: string;
  /** Bot command prefix and name. */
  commandPrefix?: string;
  commandName?: string;
  /** Attachment card and link-preview accents. */
  attachment?: string;
  preview?: string;
}

/** A palette with every optional semantic color resolved. */
export interface ResolvedThemePalette extends ThemePalette {
  online: string;
  away: string;
  busy: string;
  offline: string;
  avatarA: string;
  avatarB: string;
  avatarC: string;
  avatarD: string;
  bot: string;
  mention: string;
  link: string;
  commandPrefix: string;
  commandName: string;
  attachment: string;
  preview: string;
}

export const ADVANCED_THEME_MOTIONS = [
  "none",
  "fade",
  "lift",
  "snap",
  "glide",
  "bloom",
  "reveal",
  "glint",
  "default",
] as const;

export const ADVANCED_THEME_PROFILES = [
  "aero7",
  "vista",
  "retro95",
  "xp",
  "aeroglass",
  "snow",
  "mac-classic",
] as const;

export const ADVANCED_THEME_COLORWAYS = [
  "pink",
  "white",
  "graphite",
  "metal",
  "black",
] as const;

export interface AdvancedThemeAsset {
  id: string;
  name: string;
  mime: string;
  size?: number;
  /** Remote URL served by the account or a server theme. */
  url?: string;
}

export interface AdvancedTheme {
  css: string;
  profile?: (typeof ADVANCED_THEME_PROFILES)[number];
  colorway?: (typeof ADVANCED_THEME_COLORWAYS)[number];
  motion: (typeof ADVANCED_THEME_MOTIONS)[number];
  /** Uploaded images referenced in css as url([index]), in order. */
  assets?: AdvancedThemeAsset[];
}

export interface Theme {
  id: string;
  name: string;
  /** Server themes: changes when the admin edits the theme. */
  revision?: number;
  origin: ThemeOrigin;
  background: ThemeBackground;
  overlay: number;
  blur: number;
  fit: "cover" | "contain";
  position: string;
  palette?: Partial<ThemePalette>;
  /** Advanced presentation is applied only on this device. */
  advanced?: AdvancedTheme;
  soundPackId?: string | null;
  soundOverrides?: Partial<Record<SoundSlot, SoundSource>>;
  sync?: ThemeSync;
  /** Local host themes may be published to the embedded server. */
  published?: boolean;
  publishedId?: string;
  /** Server themes may be applied automatically while connected. */
  forced?: boolean;
  startsAt?: number;
  endsAt?: number;
}

export interface SoundPack {
  id: string;
  name: string;
  origin: "builtin" | "server" | "account" | "official" | "device";
  /** Catalog revision for official packs; ignored by local packs. */
  revision?: number;
  slots: Partial<Record<SoundSlot, SoundSource>>;
  sync?: ThemeSync;
}

export interface ForcedTheme {
  /** serverUrl + event theme id + revision. */
  key: string;
  themeId: string;
  eventId: string;
  serverUrl: string;
  baselineId: string;
  revision?: number;
  endsAt?: number;
}

export interface ServerThemeCache {
  themes: Theme[];
  packs: SoundPack[];
  savedAt?: number;
}

export interface AccountThemeLink {
  localId: string;
  remoteId: string;
  serverUrl: string;
  state: "synced" | "dirty";
  version?: number;
}

export interface ThemePreferences {
  version: 1;
  activeId: string;
  selectedPackId: string | null;
  dismissedForced: string[];
  baselineId: string | null;
  forced: ForcedTheme | null;
  pendingDeletes: Array<{ remoteId: string; serverUrl?: string }>;
  accountLinks: Record<string, AccountThemeLink>;
  /** Last server whose public catalog fed this account on this device. */
  serverUrl: string | null;
}

/** Device-wide library shared by every account on this computer. */
export interface DeviceThemeLibraryState {
  version: 1;
  themes: Theme[];
  packs: SoundPack[];
  /** Read-only cache of the build provider's catalog. */
  officialThemes?: Theme[];
  officialPacks?: SoundPack[];
  officialRevision?: number;
}

export interface AccountThemeCache {
  version: 1;
  themes: Theme[];
}

export interface PersistedThemeState {
  version: 1;
  activeId: string;
  themes: Theme[];
  packs: SoundPack[];
  selectedPackId: string | null;
  dismissedForced: string[];
  baselineId: string | null;
  forced: ForcedTheme | null;
  serverCache?: Record<string, ServerThemeCache>;
  /** Legacy single-server cache, migrated on load. */
  serverThemes?: Theme[];
  serverPacks?: SoundPack[];
  serverUrl?: string | null;
  pendingDeletes?: Array<{ remoteId: string; serverUrl?: string }>;
}

export const SOUND_SLOTS: SoundSlot[] = [
  "join",
  "move",
  "leave",
  "micOn",
  "micOff",
  "deafenOn",
  "deafenOff",
  "screen",
  "shake",
  "notification",
];

/** Image entry exchanged with the VS Code theme repository/extension. */
export interface EditorImageFile {
  index: number;
  assetId?: string;
  name: string;
  mime: string;
  size?: number;
  file?: string;
  dataBase64?: string;
}

/** Sound entry exchanged with the VS Code theme repository/extension. */
export interface EditorSoundFile {
  slot: SoundSlot;
  kind: "default" | "custom";
  assetId?: string;
  name: string;
  mime: string;
  size?: number;
  file?: string;
  dataBase64?: string;
}

export interface EditorThemeSnapshot {
  themeId: string;
  name: string;
  motion: AdvancedTheme["motion"];
  profile?: AdvancedTheme["profile"];
  colorway?: AdvancedTheme["colorway"];
  revision: number;
  css: string;
  images: EditorImageFile[];
  sounds: EditorSoundFile[];
  /** Effective default sounds (used for "Usar padrão" and MCP reset). */
  soundDefaults: EditorSoundFile[];
}

export interface EditorThemePayload {
  css: string;
  images: EditorImageFile[];
  sounds: EditorSoundFile[];
  revision?: number;
}

export interface EditorApplyResult {
  ok: boolean;
  error?: string;
  code?: string;
  diagnostics?: Array<{
    line: number;
    column: number;
    message: string;
    code?: string;
    severity?: "error" | "warning";
  }>;
  imageAssetIds?: string[];
  soundAssetIds?: Record<string, string>;
}

export type EditorCreateRequest =
  | { kind: "new"; name?: string; baseThemeId?: string }
  | { kind: "predefined"; presetId: string }
  | { kind: "duplicate"; sourceThemeId: string };

export const MAX_ACCOUNT_THEMES = 10;
export { MAX_IMAGE_BYTES, MAX_GIF_BYTES, MAX_SOUND_BYTES } from "@shared/theme";
export const MAX_ACCOUNT_BYTES = 50 * 1024 * 1024;
