import { normalizeAdvancedTheme } from "./advanced";
import {
  deleteThemeAsset,
  readThemeAsset,
  saveThemeAsset,
} from "./local-library";
import { createZip, isZipData, readZip, type ZipEntryInput } from "@shared/zip";
import {
  SOUND_SLOTS,
  type AdvancedThemeAsset,
  type SoundSlot,
  type SoundSource,
  type Theme,
  type ThemeBackground,
} from "@/types/theme";

interface PackagedAsset {
  mime: string;
  name: string;
  /** Legacy JSON package (v1): Base64 data. */
  data?: string;
  /** ZIP package (v2): path inside the archive. */
  file?: string;
  size?: number;
}

interface ThemePackage {
  format: "vertice-theme";
  version: 1 | 2;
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
    /** Optional extra images used by advanced CSS as url([index]). */
    advanced?: Array<PackagedAsset | undefined>;
  };
}

export interface ImportedTheme {
  theme: Theme;
  assets: {
    background?: string;
    sounds: Partial<Record<SoundSlot, string>>;
  };
}

const IMAGE_EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
};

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

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function extensionFrom(mime: string, name: string, fallback: string): string {
  const type = String(mime ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const fromMime = IMAGE_EXT_BY_MIME[type] ?? AUDIO_EXT_BY_MIME[type];
  if (fromMime) return fromMime;
  const match = /\.([A-Za-z0-9]{1,5})$/.exec(String(name ?? ""));
  if (match) return match[1]!.toLowerCase();
  return fallback;
}

function normalizeZipPath(value: string): string {
  return String(value ?? "")
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/^\/+/, "");
}

function resolveZipPath(baseDir: string, file: string): string[] {
  const relative = normalizeZipPath(file);
  if (!relative) return [];
  const candidates: string[] = [];
  for (const prefix of [baseDir, ""]) {
    const parts = `${prefix}${relative}`.split("/");
    const clean: string[] = [];
    for (const part of parts) {
      if (!part || part === ".") continue;
      if (part === "..") {
        clean.pop();
        continue;
      }
      clean.push(part);
    }
    const joined = clean.join("/");
    if (joined && !candidates.includes(joined)) candidates.push(joined);
  }
  return candidates;
}

function decodeBase64Bytes(data: string): Uint8Array {
  const clean = String(data ?? "")
    .replace(/^data:[^,]*;base64,/i, "")
    .replace(/\s+/g, "");
  if (!clean) throw new Error("Asset vazio no pacote.");
  let binary: string;
  try {
    binary = atob(clean);
  } catch {
    throw new Error("Asset Base64 inválido no pacote.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function exportThemePackage(theme: Theme): Promise<Blob> {
  const files: ZipEntryInput[] = [];
  const assets: NonNullable<ThemePackage["assets"]> = {};
  let backgroundPayload: ThemeBackground = cloneValue(theme.background);
  if (theme.background.kind === "media") {
    backgroundPayload = { kind: "media", mime: theme.background.mime };
    if (theme.background.assetId) {
      const asset = await readThemeAsset(theme.background.assetId);
      if (asset) {
        const ext = extensionFrom(asset.mime, asset.name, "bin");
        const file = `assets/background.${ext}`;
        const data = new Uint8Array(await asset.blob.arrayBuffer());
        files.push({ name: file, data });
        assets.background = {
          mime: asset.mime,
          name: asset.name,
          file,
          size: data.length,
        };
      } else if (theme.background.url) {
        backgroundPayload = {
          kind: "media",
          mime: theme.background.mime,
          url: theme.background.url,
        };
      }
    } else if (theme.background.url) {
      backgroundPayload = {
        kind: "media",
        mime: theme.background.mime,
        url: theme.background.url,
      };
    }
  }

  const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {};
  for (const [slot, source] of Object.entries(theme.soundOverrides ?? {})) {
    if (!source) continue;
    if (source.kind === "asset") {
      const asset = await readThemeAsset(source.assetId);
      if (!asset) continue;
      const ext = extensionFrom(asset.mime, asset.name, "bin");
      const file = `assets/sounds/${slot}.${ext}`;
      const data = new Uint8Array(await asset.blob.arrayBuffer());
      files.push({ name: file, data });
      assets.sounds ??= {};
      assets.sounds[slot as SoundSlot] = {
        mime: asset.mime,
        name: asset.name,
        file,
        size: data.length,
      };
    } else {
      soundOverrides[slot as SoundSlot] = source;
    }
  }

  const advanced = theme.advanced ? cloneValue(theme.advanced) : undefined;
  if (advanced?.assets?.length) {
    const advancedAssets: Array<PackagedAsset | undefined> = [];
    let hasFiles = false;
    for (const [index, asset] of advanced.assets.entries()) {
      const record = asset.id
        ? await readThemeAsset(asset.id).catch(() => null)
        : null;
      if (!record) {
        advancedAssets[index] = undefined;
        continue;
      }
      const mime = record.mime || asset.mime;
      const name = record.name || asset.name;
      const ext = extensionFrom(mime, name, "png");
      const file = `assets/images/${String(index).padStart(3, "0")}.${ext}`;
      const data = new Uint8Array(await record.blob.arrayBuffer());
      files.push({ name: file, data });
      advancedAssets[index] = { mime, name, file, size: data.length };
      hasFiles = true;
    }
    if (hasFiles) assets.advanced = advancedAssets;
  }

  const payload: ThemePackage = {
    format: "vertice-theme",
    version: 2,
    theme: {
      name: theme.name,
      background: backgroundPayload,
      overlay: theme.overlay,
      blur: theme.blur,
      fit: theme.fit,
      position: theme.position,
      palette: theme.palette,
      advanced,
      soundPackId: theme.soundPackId ?? null,
      soundOverrides,
    },
    assets,
  };
  const manifest: ZipEntryInput = {
    name: "theme.json",
    data: textEncoder.encode(JSON.stringify(payload)),
  };
  return new Blob([createZip([manifest, ...files]) as BlobPart], {
    type: "application/zip",
  });
}

async function cleanupAssets(ids: string[]): Promise<void> {
  for (const id of ids)
    await deleteThemeAsset(id).catch(() => undefined);
}

async function importManifest(
  parsed: Partial<ThemePackage>,
  resolveFile: (path: string) => Uint8Array | null,
): Promise<ImportedTheme> {
  if (
    !parsed ||
    typeof parsed !== "object" ||
    parsed.format !== "vertice-theme" ||
    !parsed.theme ||
    typeof parsed.theme !== "object"
  )
    throw new Error("This file is not a Vértice theme.");
  const createdAssets: string[] = [];
  const saveBytes = async (
    bytes: Uint8Array,
    mime: string,
    name: string,
  ): Promise<string> => {
    const id = await saveThemeAsset(
      new Blob([bytes as BlobPart], { type: mime }),
      { name, mime },
    );
    createdAssets.push(id);
    return id;
  };
  try {
    const advanced = normalizeAdvancedTheme(parsed.theme.advanced);
    const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {
      ...(parsed.theme.soundOverrides ?? {}),
    };
    const assets: ImportedTheme["assets"] = { sounds: {} };

    const loadAsset = async (
      entry: PackagedAsset | null | undefined,
      fallbackName: string,
      fallbackMime: string,
    ): Promise<{
      id: string;
      mime: string;
      name: string;
      size: number;
    } | null> => {
      if (!entry || typeof entry !== "object") return null;
      let bytes: Uint8Array | null = null;
      if (typeof entry.data === "string") {
        bytes = decodeBase64Bytes(entry.data);
      } else if (typeof entry.file === "string" && entry.file.trim()) {
        bytes = resolveFile(entry.file);
        if (!bytes)
          throw new Error(`Arquivo ausente no ZIP: ${entry.file}`);
      } else {
        return null;
      }
      const mime =
        String(entry.mime ?? "")
          .split(";")[0]
          ?.trim()
          .toLowerCase() || fallbackMime;
      const name =
        String(entry.name ?? "").trim() || fallbackName || "asset";
      const id = await saveBytes(bytes, mime, name);
      return { id, mime, name, size: bytes.length };
    };

    let background: ThemeBackground =
      parsed.theme.background && typeof parsed.theme.background === "object"
        ? cloneValue(parsed.theme.background)
        : { kind: "solid", color: "#101312" };
    if (parsed.assets?.background) {
      const loaded = await loadAsset(
        parsed.assets.background,
        "background",
        "image/png",
      );
      if (loaded) {
        background = {
          kind: "media",
          assetId: loaded.id,
          mime: loaded.mime,
        };
        assets.background = loaded.id;
      }
    }

    for (const [slot, source] of Object.entries(
      parsed.assets?.sounds ?? {},
    )) {
      if (!source) continue;
      const loaded = await loadAsset(source, `${slot}.mp3`, "audio/mpeg");
      if (!loaded) continue;
      soundOverrides[slot as SoundSlot] = {
        kind: "asset",
        assetId: loaded.id,
      };
      assets.sounds[slot as SoundSlot] = loaded.id;
    }

    let resolvedAdvanced = advanced;
    if (advanced?.assets?.length) {
      const packagedAssets = Array.isArray(parsed.assets?.advanced)
        ? parsed.assets.advanced
        : [];
      const nextAssets: AdvancedThemeAsset[] = [];
      let changed = false;
      for (const [index, asset] of advanced.assets.entries()) {
        const packaged = packagedAssets[index];
        if (packaged) {
          const loaded = await loadAsset(
            packaged,
            asset.name || `image-${index + 1}`,
            asset.mime || "image/png",
          );
          if (loaded) {
            nextAssets.push({
              id: loaded.id,
              name: loaded.name || asset.name,
              mime: loaded.mime || asset.mime,
              ...(loaded.size >= 0 ? { size: loaded.size } : {}),
            });
            changed = true;
            continue;
          }
        }
        nextAssets.push({ ...asset });
      }
      if (changed) {
        resolvedAdvanced = normalizeAdvancedTheme({
          ...advanced,
          assets: nextAssets,
        });
      }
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
        advanced: resolvedAdvanced,
        soundPackId: parsed.theme.soundPackId ?? null,
        soundOverrides,
        sync: { state: "local" },
      },
      assets,
    };
  } catch (error) {
    await cleanupAssets(createdAssets);
    throw error;
  }
}

function findManifest(
  entries: Map<string, Uint8Array>,
): { path: string; parsed: Partial<ThemePackage> } | null {
  const candidates = [...entries.keys()]
    .filter(
      (name) =>
        /\.json$/i.test(name) ||
        /\.vertice-theme$/i.test(name) ||
        /(?:^|\/)theme$/i.test(name),
    )
    .sort(
      (a, b) =>
        a.split("/").length - b.split("/").length ||
        a.length - b.length ||
        a.localeCompare(b),
    );
  for (const path of candidates) {
    const bytes = entries.get(path);
    if (!bytes || bytes.length > 64 * 1024 * 1024) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(textDecoder.decode(bytes));
    } catch {
      continue;
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      (parsed as Partial<ThemePackage>).format === "vertice-theme" &&
      (parsed as Partial<ThemePackage>).theme &&
      typeof (parsed as Partial<ThemePackage>).theme === "object"
    )
      return { path, parsed: parsed as Partial<ThemePackage> };
  }
  return null;
}

async function importRepositoryZip(
  entries: Map<string, Uint8Array>,
): Promise<ImportedTheme | null> {
  const stylesPath = [...entries.keys()]
    .filter((name) => name.endsWith("styles.vertice-theme"))
    .sort(
      (a, b) =>
        a.split("/").length - b.split("/").length ||
        a.length - b.length ||
        a.localeCompare(b),
    )[0];
  if (!stylesPath) return null;
  const baseDir = stylesPath.slice(
    0,
    stylesPath.length - "styles.vertice-theme".length,
  );
  const readEntry = (relative: string): Uint8Array | null => {
    for (const candidate of resolveZipPath(baseDir, relative))
      if (entries.has(candidate)) return entries.get(candidate)!;
    return null;
  };
  const css = textDecoder.decode(entries.get(stylesPath)!);
  const indexBytes = readEntry("index.json");
  let index: Record<string, unknown> = {};
  if (indexBytes) {
    try {
      const parsed = JSON.parse(textDecoder.decode(indexBytes));
      if (parsed && typeof parsed === "object")
        index = parsed as Record<string, unknown>;
    } catch {
      /* use defaults */
    }
  }
  const createdAssets: string[] = [];
  const saveBytes = async (
    bytes: Uint8Array,
    mime: string,
    name: string,
  ): Promise<string> => {
    const id = await saveThemeAsset(
      new Blob([bytes as BlobPart], { type: mime }),
      { name, mime },
    );
    createdAssets.push(id);
    return id;
  };
  try {
    const imagesManifest = Array.isArray(index.images)
      ? (index.images as Array<Record<string, unknown>>).slice()
      : [];
    imagesManifest.sort(
      (a, b) => (Number(a.index) || 0) - (Number(b.index) || 0),
    );
    const advancedAssets: AdvancedThemeAsset[] = [];
    for (const [position, image] of imagesManifest.entries()) {
      const file = normalizeZipPath(String(image.file ?? ""));
      if (!file) continue;
      const bytes = readEntry(file);
      if (!bytes) throw new Error(`Imagem ausente no ZIP: ${file}`);
      const ext = (file.split(".").pop() ?? "").toLowerCase();
      const mime =
        String(image.mime ?? "")
          .split(";")[0]
          ?.trim()
          .toLowerCase() ||
        IMAGE_MIME_BY_EXT[ext] ||
        "image/png";
      const name =
        String(image.name ?? "").trim() ||
        file.split("/").pop() ||
        `image-${position + 1}`;
      const id = await saveBytes(bytes, mime, name);
      advancedAssets.push({ id, name, mime, size: bytes.length });
    }

    const soundOverrides: Partial<Record<SoundSlot, SoundSource>> = {};
    const soundAssets: Partial<Record<SoundSlot, string>> = {};
    const soundManifest = Array.isArray(index.sounds)
      ? (index.sounds as Array<Record<string, unknown>>)
      : [];
    for (const sound of soundManifest) {
      if (sound.kind !== "custom") continue;
      const slot = String(sound.slot ?? "") as SoundSlot;
      const file = normalizeZipPath(String(sound.file ?? ""));
      if (!file || !SOUND_SLOTS.includes(slot)) continue;
      const bytes = readEntry(file);
      if (!bytes) throw new Error(`Som ausente no ZIP: ${file}`);
      const ext = (file.split(".").pop() ?? "").toLowerCase();
      const mime =
        String(sound.mime ?? "")
          .split(";")[0]
          ?.trim()
          .toLowerCase() ||
        AUDIO_MIME_BY_EXT[ext] ||
        "audio/mpeg";
      const name =
        String(sound.name ?? "").trim() ||
        file.split("/").pop() ||
        `${slot}.mp3`;
      const id = await saveBytes(bytes, mime, name);
      soundOverrides[slot] = { kind: "asset", assetId: id };
      soundAssets[slot] = id;
    }

    const advanced = normalizeAdvancedTheme({
      css,
      motion: typeof index.motion === "string" ? index.motion : "fade",
      ...(typeof index.profile === "string" ? { profile: index.profile } : {}),
      ...(typeof index.colorway === "string"
        ? { colorway: index.colorway }
        : {}),
      ...(advancedAssets.length ? { assets: advancedAssets } : {}),
    });
    return {
      theme: {
        id: `imported-${Date.now()}`,
        name:
          typeof index.name === "string" && index.name.trim()
            ? index.name.trim()
            : "Imported theme",
        origin: "device",
        background: { kind: "solid", color: "#101312" },
        overlay: 0,
        blur: 0,
        fit: "cover",
        position: "center",
        advanced,
        soundPackId: null,
        soundOverrides,
        sync: { state: "local" },
      },
      assets: { sounds: soundAssets },
    };
  } catch (error) {
    await cleanupAssets(createdAssets);
    throw error;
  }
}

async function readZipThemePackage(
  bytes: Uint8Array,
): Promise<ImportedTheme> {
  const entries = await readZip(bytes);
  const manifest = findManifest(entries);
  if (manifest) {
    const baseDir = manifest.path.includes("/")
      ? manifest.path.slice(0, manifest.path.lastIndexOf("/") + 1)
      : "";
    return importManifest(manifest.parsed, (file) => {
      for (const candidate of resolveZipPath(baseDir, file))
        if (entries.has(candidate)) return entries.get(candidate)!;
      return null;
    });
  }
  const repository = await importRepositoryZip(entries);
  if (repository) return repository;
  throw new Error("This file is not a Vértice theme.");
}

export async function readThemePackage(file: File): Promise<ImportedTheme> {
  const bytes =
    typeof file.arrayBuffer === "function"
      ? new Uint8Array(await file.arrayBuffer())
      : textEncoder.encode(await file.text());
  if (isZipData(bytes)) return readZipThemePackage(bytes);
  let parsed: Partial<ThemePackage>;
  try {
    parsed = JSON.parse(textDecoder.decode(bytes)) as Partial<ThemePackage>;
  } catch {
    throw new Error("This file is not a Vértice theme.");
  }
  return importManifest(parsed, () => null);
}
