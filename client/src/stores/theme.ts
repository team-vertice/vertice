import { create } from "zustand";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";
import { canalDeSinalizacao } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { getDesktopBridge } from "@/lib/desktop/bridge";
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
  defaultThemeState,
  deleteThemeAsset,
  loadServerCache,
  loadThemeState,
  pruneThemeAssets,
  readThemeAsset,
  saveThemeAsset,
  saveServerCache,
  saveThemeState,
  themeStateExists,
  themeStorageKey,
} from "@/lib/theme/storage";
import type {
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
} from "@/types/theme";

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
  themes: Theme[];
  packs: SoundPack[];
  serverThemes: Theme[];
  serverPacks: SoundPack[];
  serverUrl: string | null;
  serverCache: Record<string, ServerThemeCache>;
  activeId: string;
  selectedPackId: string | null;
  dismissedForced: string[];
  baselineId: string | null;
  forced: ForcedTheme | null;
  pendingDeletes: Array<{ remoteId: string; serverUrl?: string }>;
  /** Theme namespace: account id, or null for the device/guest. */
  ownerId: string | null;
  setOwner: (ownerId: string | null) => Promise<void>;
  accountBusy: boolean;
  accountError: string | null;
  load: () => Promise<void>;
  syncAccount: () => Promise<void>;
  uploadTheme: (id: string) => Promise<void>;
  removeThemeFromAccount: (id: string) => Promise<void>;
  publishTheme: (id: string, forced: boolean) => Promise<void>;
  unpublishTheme: (id: string) => Promise<void>;
  exportTheme: (id: string) => Promise<Blob>;
  importTheme: (file: File) => Promise<Theme>;
  applyTheme: (id: string) => void;
  saveTheme: (draft: ThemeDraft, files?: ThemeAssetFiles) => Promise<Theme>;
  deleteTheme: (id: string) => Promise<void>;
  duplicateTheme: (id: string) => Promise<Theme | null>;
  saveSoundPack: (
    draft: SoundPackDraft,
    files?: { sounds?: Partial<Record<SoundSlot, File | null>> },
  ) => Promise<SoundPack>;
  deleteSoundPack: (id: string) => Promise<void>;
  selectSoundPack: (id: string | null) => void;
  loadServerThemes: (serverUrl?: string | null) => Promise<void>;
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

function persistedState(state: ThemeStore) {
  return {
    version: 1 as const,
    activeId: state.activeId,
    themes: state.themes,
    packs: state.packs,
    selectedPackId: state.selectedPackId,
    dismissedForced: state.dismissedForced.slice(-80),
    baselineId: state.baselineId,
    forced: state.forced,
    serverUrl: state.serverUrl,
    pendingDeletes: state.pendingDeletes,
  };
}

function resolveServerCache(
  stored: PersistedThemeState,
): Record<string, ServerThemeCache> {
  const device = loadServerCache();
  const legacy = stored.serverCache ?? {};
  const legacyKeys = Object.keys(legacy);
  if (legacyKeys.length === 0) return device;
  const merged = { ...legacy, ...device };
  if (Object.keys(merged).length !== Object.keys(device).length) {
    saveServerCache(merged);
  }
  return merged;
}

function save(state: ThemeStore): void {
  saveThemeState(persistedState(state), themeStorageKey(state.ownerId));
  // Server themes are public, so the device keeps a single cache shared by
  // every local account. It is never uploaded to the account.
  saveServerCache(state.serverCache);
}

function collectAssetIds(themes: Theme[], packs: SoundPack[]): Set<string> {
  const ids = new Set<string>();
  for (const theme of themes) {
    if (theme.background.kind === "media" && theme.background.assetId)
      ids.add(theme.background.assetId);
    for (const source of Object.values(theme.soundOverrides ?? {}))
      if (source?.kind === "asset") ids.add(source.assetId);
  }
  for (const pack of packs)
    for (const source of Object.values(pack.slots))
      if (source?.kind === "asset") ids.add(source.assetId);
  return ids;
}

function collectAllAssetIds(): Set<string> {
  const ids = new Set<string>();
  try {
    const base = themeStorageKey(null);
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || (key !== base && !key.startsWith(`${base}:user:`))) continue;
      const stored = loadThemeState(key);
      for (const id of collectAssetIds(stored.themes, stored.packs))
        ids.add(id);
    }
  } catch {
    /* private mode */
  }
  return ids;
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

function applyPalette(theme: Theme | undefined): void {
  if (typeof document === "undefined") return;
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
  const root = document.documentElement.style;
  root.setProperty("--lime", accent);
  root.setProperty("--lime-text", accentText);
  root.setProperty("--lime-dark", darken(accent, 0.25));
  // Hover must follow the accent and always move away from the text color, so
  // the same rule works on dark and light themes.
  root.setProperty(
    "--lime-hover",
    mix(accent, onAccent(accent) === "#ffffff" ? "#000000" : "#ffffff", 0.12),
  );
  root.setProperty("--canvas", canvas);
  root.setProperty("--panel", panel);
  root.setProperty("--panel-soft", panelSoft);
  root.setProperty("--ink", inkCanvas);
  root.setProperty("--ink-light", inkLight);
  root.setProperty("--ink-canvas", inkCanvas);
  root.setProperty("--ink-panel", inkPanel);
  root.setProperty("--ink-panel-soft", inkPanelSoft);
  root.setProperty("--ink-field", inkField);
  root.setProperty("--field", field);
  root.setProperty("--muted", muted);
  root.setProperty("--faint", muted);
  root.setProperty("--line", lineColor(inkCanvas));
  root.setProperty("--coral", dangerText);
  root.setProperty("--yellow", warningText);
  root.setProperty("--erro", dangerText);
  root.setProperty("--on-accent", onAccent(accent));
  root.setProperty("--status-online", palette.online);
  root.setProperty("--status-away", palette.away);
  root.setProperty("--status-busy", palette.busy);
  root.setProperty("--status-offline", palette.offline);
  root.setProperty("--avatar-a", palette.avatarA);
  root.setProperty("--avatar-b", palette.avatarB);
  root.setProperty("--avatar-c", palette.avatarC);
  root.setProperty("--avatar-d", palette.avatarD);
  root.setProperty("--avatar-a-ink", onAccent(palette.avatarA));
  root.setProperty("--avatar-b-ink", onAccent(palette.avatarB));
  root.setProperty("--avatar-c-ink", onAccent(palette.avatarC));
  root.setProperty("--avatar-d-ink", onAccent(palette.avatarD));
  root.setProperty("--bot", palette.bot);
  root.setProperty("--on-bot", onAccent(palette.bot));
  root.setProperty("--mention", palette.mention);
  root.setProperty("--on-mention", onAccent(palette.mention));
  root.setProperty("--link", palette.link);
  root.setProperty("--command-prefix", palette.commandPrefix);
  root.setProperty("--command-name", palette.commandName);
  root.setProperty("--attachment", palette.attachment);
  root.setProperty("--preview", palette.preview);
}

function findThemeIn(state: ThemeStore, id: string): Theme | undefined {
  return (
    state.themes.find((theme) => theme.id === id) ??
    state.serverThemes.find((theme) => theme.id === id) ??
    findBuiltinTheme(id)
  );
}

function findPackIn(state: ThemeStore, id: string | null): SoundPack | undefined {
  if (!id) return undefined;
  return (
    state.packs.find((pack) => pack.id === id) ??
    state.serverPacks.find((pack) => pack.id === id) ??
    (BUILTIN_SOUND_PACK.id === id ? BUILTIN_SOUND_PACK : undefined)
  );
}

export const useTheme = create<ThemeStore>((set, get) => {
  const applyStored = (stored: PersistedThemeState, ownerId: string | null) => {
    const localIds = new Set(stored.themes.map((theme) => theme.id));
    const builtinIds = new Set(BUILTIN_THEMES.map((theme) => theme.id));
    const cache = resolveServerCache(stored);
    const currentServerUrl = stored.serverUrl ?? null;
    const cachedServer = currentServerUrl ? cache[currentServerUrl] : null;
    const serverThemes = cachedServer?.themes ?? [];
    const serverPacks = cachedServer?.packs ?? [];
    const serverIds = new Set(serverThemes.map((theme) => theme.id));
    const activeId =
      stored.forced &&
      !localIds.has(stored.activeId) &&
      !builtinIds.has(stored.activeId) &&
      !serverIds.has(stored.activeId)
        ? stored.forced.baselineId
        : stored.activeId;
    set({
      ready: true,
      ownerId,
      themes: stored.themes,
      packs: stored.packs,
      serverThemes,
      serverPacks,
      serverUrl: currentServerUrl,
      serverCache: cache,
      activeId,
      selectedPackId: stored.selectedPackId,
      dismissedForced: stored.dismissedForced,
      baselineId: stored.baselineId,
      forced: stored.forced,
      pendingDeletes: stored.pendingDeletes ?? [],
    });
    applySounds();
  };

  const applySounds = () => {
    const state = get();
    const theme = findThemeIn(state, state.activeId);
    applyPalette(theme);
    const selected = findPackIn(state, state.selectedPackId);
    const embedded = findPackIn(state, theme?.soundPackId ?? null);
    setActiveSoundPack(
      selected ?? embedded ?? BUILTIN_SOUND_PACK,
      theme?.soundOverrides ?? {},
    );
    clearSoundCache();
  };

  const applyForced = (theme: Theme, serverUrl: string) => {
    const state = get();
    const key = `${serverUrl}:${theme.id}`;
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
      endsAt: theme.endsAt,
    };
    set({ forced, activeId: theme.id, baselineId: forced.baselineId });
    applySounds();
    save(get());
  };

  const restoreBaseline = () => {
    const state = get();
    if (!state.forced) return;
    const activeId = state.forced.baselineId || state.baselineId || DEFAULT_THEME_ID;
    set({ activeId, forced: null, baselineId: null });
    applySounds();
    save(get());
  };

  return {
    ready: false,
    themes: [],
    packs: [],
    serverThemes: [],
    serverPacks: [],
    serverUrl: null,
    serverCache: {},
    activeId: DEFAULT_THEME_ID,
    selectedPackId: null,
    dismissedForced: [],
    baselineId: null,
    forced: null,
    pendingDeletes: [],
    ownerId: null,
    accountBusy: false,
    accountError: null,

    allThemes: () => [
      ...get().themes,
      ...get().serverThemes,
      ...BUILTIN_THEMES,
    ],

    allPacks: () => [...get().packs, ...get().serverPacks, BUILTIN_SOUND_PACK],

    syncAccount: async () => {
      const profile = useCall.getState().perfil;
      if (!profile?.id || !canalDeSinalizacao().token) {
        set({ accountError: "Sign in to use account themes." });
        return;
      }
      set({ accountBusy: true, accountError: null });
      try {
        const baseUrl = enderecoHttpDoServidor();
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
        const themes = [...get().themes];
        for (const item of remote) {
          const index = themes.findIndex(
            (theme) => theme.sync?.remoteId === item.id,
          );
          const existing = index >= 0 ? themes[index] : null;
          if (existing && existing.sync?.state !== "downloaded") continue;
          let background = item.background;
          if (
            background.kind === "media" &&
            background.url &&
            !background.assetId
          ) {
            try {
              const blob = await downloadAccountAsset(background.url);
              const assetId = await saveThemeAsset(blob, {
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
          const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {};
          for (const [slot, source] of Object.entries(
            item.soundOverrides ?? {},
          )) {
            if (source.kind === "url") {
              try {
                const blob = await downloadAccountAsset(source.url);
                const assetId = await saveThemeAsset(blob, {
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
          const downloaded: Theme = {
            ...item,
            origin: "account",
            background,
            soundOverrides,
            sync: {
              state: "downloaded",
              remoteId: item.id,
              serverUrl: enderecoHttpDoServidor(),
              accountId: profile.id ?? undefined,
              version: item.sync?.version,
              downloadedAt: Date.now(),
            },
          };
          if (index >= 0) themes[index] = downloaded;
          else themes.push(downloaded);
        }
        set({ themes });
        save(get());
        if (get().activeId) applySounds();
        await pruneThemeAssets(collectAllAssetIds()).catch(
          () => undefined,
        );
      } catch (error) {
        set({ accountError: String((error as Error)?.message ?? error) });
      } finally {
        set({ accountBusy: false });
      }
    },

    uploadTheme: async (id) => {
      const profile = useCall.getState().perfil;
      if (!profile?.id || !canalDeSinalizacao().token)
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
        const remote = theme.sync?.remoteId
          ? await updateAccountTheme(theme.sync.remoteId, metadata)
          : await createAccountTheme(metadata);
        const remoteId = remote.id;
        if (theme.background.kind === "media" && theme.background.assetId) {
          const asset = await readThemeAsset(theme.background.assetId);
          if (asset)
            await uploadAccountAsset(
              remoteId,
              "background",
              null,
              asset.blob,
              asset.mime,
            );
        }
        for (const [slot, source] of Object.entries(
          theme.soundOverrides ?? {},
        )) {
          if (source.kind !== "asset") continue;
          const asset = await readThemeAsset(source.assetId);
          if (asset)
            await uploadAccountAsset(
              remoteId,
              "sound",
              slot,
              asset.blob,
              asset.mime,
            );
        }
        const themes = get().themes.map((item) =>
          item.id === id
            ? {
                ...item,
                sync: {
                  state: "synced" as const,
                  remoteId,
                  serverUrl: enderecoHttpDoServidor(),
                  accountId: profile.id ?? undefined,
                  version: Date.now(),
                },
              }
            : item,
        );
        set({ themes });
        save(get());
      } catch (error) {
        set({ accountError: String((error as Error)?.message ?? error) });
        throw error;
      } finally {
        set({ accountBusy: false });
      }
    },

    removeThemeFromAccount: async (id) => {
      const theme = get().themes.find((item) => item.id === id);
      if (!theme?.sync?.remoteId) return;
      set({ accountBusy: true, accountError: null });
      try {
        await deleteAccountTheme(theme.sync.remoteId);
        const themes = get().themes.map((item) =>
          item.id === id
            ? { ...item, sync: { state: "local" as const } }
            : item,
        );
        set({ themes });
        save(get());
      } catch (error) {
        set({ accountError: String((error as Error)?.message ?? error) });
        throw error;
      } finally {
        set({ accountBusy: false });
      }
    },

    publishTheme: async (id, forced) => {
      const bridge = getDesktopBridge()?.themes;
      if (!bridge) throw new Error("Publishing is only available in the desktop app.");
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
      });
      if (result.error) throw new Error(result.error);
      const themes = get().themes.map((item) =>
        item.id === id
          ? { ...item, published: true, publishedId: result.id }
          : item,
      );
      set({ themes });
      save(get());
    },

    unpublishTheme: async (id) => {
      const bridge = getDesktopBridge()?.themes;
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
      save(get());
    },

    exportTheme: async (id) => {
      const theme = findThemeIn(get(), id);
      if (!theme) throw new Error("Theme not found.");
      return exportThemePackage(theme);
    },

    importTheme: async (file) => {
      const { theme } = await readThemePackage(file);
      const imported = { ...theme, id: newId("theme") };
      const themes = [...get().themes, imported];
      set({ themes });
      save(get());
      await pruneThemeAssets(collectAllAssetIds()).catch(
        () => undefined,
      );
      return imported;
    },

    load: async () => {
      const ownerId = get().ownerId;
      const stored = loadThemeState(themeStorageKey(ownerId));
      applyStored(stored, ownerId);
      await pruneThemeAssets(collectAllAssetIds()).catch(() => undefined);
    },

    setOwner: async (ownerId) => {
      if (get().ownerId === ownerId) return;
      if (!get().ready) await get().load();
      const current = get();
      save(current);
      const key = themeStorageKey(ownerId);
      let stored: PersistedThemeState;
      if (themeStateExists(key)) {
        stored = loadThemeState(key);
      } else if (
        ownerId &&
        current.ownerId === null &&
        (current.themes.length > 0 || current.packs.length > 0)
      ) {
        // First account on this device inherits the device themes. Guests and
        // later accounts start with their own empty namespace.
        stored = persistedState(current);
        saveThemeState(stored, key);
        try {
          localStorage.removeItem(themeStorageKey(null));
        } catch {
          /* private mode */
        }
      } else {
        stored = defaultThemeState();
      }
      applyStored(stored, ownerId);
      await pruneThemeAssets(collectAllAssetIds()).catch(() => undefined);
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
      save(get());
    },

    saveTheme: async (draft, files = {}) => {
      const state = get();
      const id = draft.id ?? newId("theme");
      const existing = state.themes.find((theme) => theme.id === id);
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
        origin: existing?.origin ?? "device",
        background,
        overlay: Math.max(0, Math.min(80, draft.overlay)),
        blur: Math.max(0, Math.min(24, draft.blur)),
        fit: draft.fit,
        position: draft.position,
        palette: draft.palette,
        soundPackId: draft.soundPackId,
        soundOverrides,
        sync: existing?.sync
          ? { ...existing.sync, state: existing.sync.remoteId ? "dirty" : "local" }
          : { state: "local" },
        published: draft.published ?? existing?.published,
      };
      const themes = existing
        ? state.themes.map((item) => (item.id === id ? theme : item))
        : [...state.themes, theme];
      set({ themes });
      if (get().activeId === id) applySounds();
      save(get());
      await pruneThemeAssets(collectAllAssetIds()).catch(
        () => undefined,
      );
      return theme;
    },

    deleteTheme: async (id) => {
      const state = get();
      const target = state.themes.find((theme) => theme.id === id);
      let pendingDeletes = state.pendingDeletes;
      if (target?.sync?.remoteId) {
        try {
          await deleteAccountTheme(target.sync.remoteId);
        } catch {
          pendingDeletes = [
            ...pendingDeletes,
            {
              remoteId: target.sync.remoteId,
              serverUrl: target.sync.serverUrl,
            },
          ];
        }
      }
      const themes = state.themes.filter((theme) => theme.id !== id);
      const wasActive = state.activeId === id;
      const forced = state.forced?.themeId === id ? null : state.forced;
      set({
        themes,
        pendingDeletes,
        ...(wasActive
          ? {
              activeId:
                forced?.baselineId || state.baselineId || DEFAULT_THEME_ID,
              baselineId: null,
            }
          : {}),
        ...(forced !== state.forced ? { forced } : {}),
      });
      save(get());
      if (wasActive) applySounds();
      await pruneThemeAssets(collectAllAssetIds()).catch(
        () => undefined,
      );
    },

    duplicateTheme: async (id) => {
      const source = findThemeIn(get(), id);
      if (!source) return null;
      let background: ThemeBackground = source.background;
      if (background.kind === "media" && background.url) {
        try {
          const response = await fetch(absoluteThemeUrl(background.url));
          if (response.ok) {
            const blob = await response.blob();
            const assetId = await saveThemeAsset(blob, {
              name: `${source.name}-background`,
              mime: blob.type || background.mime,
            });
            background = {
              kind: "media",
              assetId,
              mime: blob.type || background.mime,
            };
          }
        } catch {
          /* keep the remote URL if the download fails */
        }
      }
      const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {};
      for (const [slot, sourceSound] of Object.entries(
        source.soundOverrides ?? {},
      )) {
        if (sourceSound.kind === "url") {
          try {
            const response = await fetch(absoluteThemeUrl(sourceSound.url));
            if (response.ok) {
              const blob = await response.blob();
              const assetId = await saveThemeAsset(blob, {
                name: `${source.name}-${slot}`,
                mime: blob.type || "audio/mpeg",
              });
              soundOverrides[slot as SoundSlot] = { kind: "asset", assetId };
              continue;
            }
          } catch {
            /* keep the remote source */
          }
        }
        soundOverrides[slot as SoundSlot] = sourceSound;
      }
      const theme: Theme = {
        ...source,
        id: newId("theme"),
        name: `${source.name} copy`,
        origin: "device",
        background,
        soundOverrides,
        sync: { state: "local" },
        forced: false,
        published: false,
      };
      const themes = [...get().themes, theme];
      set({ themes });
      save(get());
      return theme;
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
        origin: existing?.origin ?? "device",
        slots,
        sync: existing?.sync ?? { state: "local" },
      };
      const packs = existing
        ? state.packs.map((item) => (item.id === id ? pack : item))
        : [...state.packs, pack];
      set({ packs });
      if (get().selectedPackId === id) applySounds();
      save(get());
      await pruneThemeAssets(collectAllAssetIds()).catch(
        () => undefined,
      );
      return pack;
    },

    deleteSoundPack: async (id) => {
      const packs = get().packs.filter((pack) => pack.id !== id);
      const selectedPackId =
        get().selectedPackId === id ? null : get().selectedPackId;
      set({ packs, selectedPackId });
      save(get());
      applySounds();
      await pruneThemeAssets(collectAllAssetIds()).catch(
        () => undefined,
      );
    },

    selectSoundPack: (id) => {
      set({ selectedPackId: id });
      save(get());
      applySounds();
    },

    loadServerThemes: async (serverUrl) => {
      const target = serverUrl ?? enderecoHttpDoServidor();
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
      // The embedded server picks a new port when 8080 is busy. The address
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
          save(get());
        } else {
          const fallback =
            get().baselineId || get().forced?.baselineId || DEFAULT_THEME_ID;
          set({ activeId: fallback, forced: null, baselineId: null });
          applySounds();
          save(get());
        }
      } else if (!findThemeIn(get(), get().activeId)) {
        const fallback =
          get().baselineId || get().forced?.baselineId || DEFAULT_THEME_ID;
        set({ activeId: fallback, forced: null, baselineId: null });
        applySounds();
        save(get());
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
        save(get());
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
          save(get());
        } else {
          const fallback =
            get().baselineId || get().forced?.baselineId || DEFAULT_THEME_ID;
          set({ activeId: fallback, forced: null, baselineId: null });
          applySounds();
          save(get());
        }
      } catch {
        // Offline: the cache for this address (if any) stays active.
      }
    },

    leaveServer: () => {
      restoreBaseline();
      set({ serverThemes: [], serverPacks: [], serverUrl: null });
      save(get());
    },

    dismissForced: () => {
      const forced = get().forced;
      if (!forced) return;
      set({
        dismissedForced: [...get().dismissedForced, forced.key].slice(-80),
      });
      restoreBaseline();
      save(get());
    },
  };
});

/** Resolve a media background to a usable URL (blob for local assets). */
export async function backgroundUrl(
  background: ThemeBackground,
): Promise<string | null> {
  if (background.kind === "media") {
    if (background.url) return absoluteThemeUrl(background.url);
    if (background.assetId) {
      const { themeAssetUrl } = await import("@/lib/theme/storage");
      return themeAssetUrl(background.assetId);
    }
  }
  return null;
}

export { readThemeAsset, deleteThemeAsset };
