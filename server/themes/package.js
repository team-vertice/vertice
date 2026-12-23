// Imports client theme packages in the admin panel: new ZIP packages (v2),
// legacy JSON .vertice-theme files and ZIPs of the local VS Code repository.
import { isZipData, readZip } from "../../shared/zip.js";

const ASSET_REFERENCE = /url\(\s*(["']?)\[(\d+)\]\1\s*\)/gi;
const INLINE_IMAGE =
  /url\(\s*(["']?)data:image\/(png|jpeg|jpg|webp|avif|gif);base64,([a-z0-9+/=\s]+?)\1\s*\)/gi;

const IMAGE_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
};

const AUDIO_MIME = {
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
  m4a: "audio/mp4",
};

const IMAGE_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

const VALID_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
]);

const VALID_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/mp4",
]);

const SOUND_SLOTS = [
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

const textDecoder = new TextDecoder();

function normalizeZipPath(value) {
  return String(value ?? "")
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/^\/+/, "");
}

function resolveZipPath(baseDir, file) {
  const relative = normalizeZipPath(file);
  if (!relative) return [];
  const candidates = [];
  for (const prefix of [baseDir, ""]) {
    const clean = [];
    for (const part of `${prefix}${relative}`.split("/")) {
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

function decodeBase64Bytes(data) {
  const clean = String(data ?? "")
    .replace(/^data:[^,]*;base64,/i, "")
    .replace(/\s+/g, "");
  if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1)
    throw new Error("Arquivo Base64 inválido no pacote.");
  try {
    return new Uint8Array(Buffer.from(clean, "base64"));
  } catch {
    throw new Error("Arquivo Base64 inválido no pacote.");
  }
}

function imageMime(value, name = "", fallback = "image/png") {
  const mime = String(value ?? "").split(";")[0]?.trim().toLowerCase() || "";
  if (mime === "image/jpg" || mime === "image/pjpeg") return "image/jpeg";
  if (VALID_IMAGE_MIMES.has(mime)) return mime;
  const ext = String(name ?? "").split(".").pop()?.toLowerCase() || "";
  return IMAGE_MIME[ext] || fallback;
}

function audioMime(value, name = "", fallback = "audio/mpeg") {
  const mime = String(value ?? "").split(";")[0]?.trim().toLowerCase() || "";
  if (mime === "audio/x-m4a") return "audio/mp4";
  if (VALID_AUDIO_MIMES.has(mime)) return mime;
  const ext = String(name ?? "").split(".").pop()?.toLowerCase() || "";
  return AUDIO_MIME[ext] || fallback;
}

function packageAssetBytes(entry, resolveFile) {
  if (!entry || typeof entry !== "object") return null;
  if (typeof entry.data === "string") return decodeBase64Bytes(entry.data);
  if (typeof entry.file === "string" && entry.file.trim()) {
    const bytes = resolveFile(entry.file.trim());
    if (!bytes) throw new Error(`Arquivo ausente no ZIP: ${entry.file}`);
    return bytes;
  }
  return null;
}

function cleanAssetEntry(entry, index, fallbackName = "") {
  const name =
    String(entry?.name ?? fallbackName ?? "").trim().slice(0, 160) ||
    `image-${index + 1}`;
  const mime = imageMime(entry?.mime, name);
  const id = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(String(entry?.id ?? ""))
    ? String(entry.id)
    : `import-${index}`;
  const size = Number(entry?.size);
  return {
    id,
    name,
    mime,
    ...(Number.isFinite(size) && size >= 0 ? { size } : {}),
  };
}

function importManifest(parsed, resolveFile) {
  if (
    !parsed ||
    typeof parsed !== "object" ||
    parsed.format !== "vertice-theme" ||
    !parsed.theme ||
    typeof parsed.theme !== "object"
  )
    throw new Error("Este arquivo não é um tema do Vértice.");

  const rawTheme = parsed.theme;
  let background = { kind: "solid", color: "#101312" };
  const rawBackground = rawTheme.background;
  if (rawBackground && typeof rawBackground === "object") {
    if (rawBackground.kind === "gradient") {
      background = {
        kind: "gradient",
        from: rawBackground.from,
        to: rawBackground.to,
        angle: Number(rawBackground.angle) || 135,
      };
    } else if (rawBackground.kind === "media") {
      background = {
        kind: "media",
        mime: imageMime(rawBackground.mime, "", "image/png"),
        ...(typeof rawBackground.url === "string" && rawBackground.url
          ? { url: rawBackground.url }
          : {}),
      };
    } else {
      background = {
        kind: "solid",
        color: String(rawBackground.color || "#101312"),
      };
    }
  }

  let backgroundAsset = null;
  if (parsed.assets?.background) {
    const entry = parsed.assets.background;
    const bytes = packageAssetBytes(entry, resolveFile);
    if (bytes) {
      const name = String(entry.name ?? "background").trim() || "background";
      const mime = imageMime(entry.mime, name);
      background = { kind: "media", mime };
      backgroundAsset = { bytes, mime, name };
    }
  }

  const soundOverrides = {};
  for (const [slot, source] of Object.entries(rawTheme.soundOverrides ?? {})) {
    if (!SOUND_SLOTS.includes(slot) || !source) continue;
    if (source.kind === "url" && source.url)
      soundOverrides[slot] = { kind: "url", url: String(source.url) };
    else if (source.kind === "builtin" && source.file)
      soundOverrides[slot] = { kind: "builtin", file: String(source.file) };
  }
  const soundAssets = {};
  for (const [slot, entry] of Object.entries(parsed.assets?.sounds ?? {})) {
    if (!entry || !SOUND_SLOTS.includes(slot)) continue;
    const bytes = packageAssetBytes(entry, resolveFile);
    if (!bytes) continue;
    const name = String(entry.name ?? `${slot}.mp3`).trim() || `${slot}.mp3`;
    const mime = audioMime(entry.mime, name);
    soundAssets[slot] = { bytes, mime, name };
  }

  let advanced;
  if (rawTheme.advanced && typeof rawTheme.advanced === "object") {
    const raw = rawTheme.advanced;
    const rawAssets = Array.isArray(raw.assets) ? raw.assets : [];
    const packagedAssets = Array.isArray(parsed.assets?.advanced)
      ? parsed.assets.advanced
      : [];
    const assets = [];
    const advancedAssets = [];
    let changedAssets = false;
    for (let index = 0; index < rawAssets.length; index += 1) {
      const base = rawAssets[index];
      const packaged = packagedAssets[index];
      const bytes = packaged ? packageAssetBytes(packaged, resolveFile) : null;
      if (bytes) {
        const name =
          String(packaged.name ?? base?.name ?? `image-${index + 1}`).trim() ||
          `image-${index + 1}`;
        const mime = imageMime(packaged.mime ?? base?.mime, name);
        assets.push(
          cleanAssetEntry(
            { ...(base ?? {}), id: `import-${index}`, name, mime },
            index,
          ),
        );
        advancedAssets[index] = { bytes, mime, name };
        changedAssets = true;
      } else {
        assets.push(
          cleanAssetEntry({ ...(base ?? {}), id: `import-${index}` }, index),
        );
      }
    }
    advanced = {
      css: String(raw.css ?? ""),
      motion: String(raw.motion ?? "fade"),
      ...(typeof raw.profile === "string" && raw.profile
        ? { profile: raw.profile }
        : {}),
      ...(typeof raw.colorway === "string" && raw.colorway
        ? { colorway: raw.colorway }
        : {}),
      ...(assets.length || changedAssets ? { assets } : {}),
    };
    if (changedAssets) {
      // Keep indexes stable even if a packaged entry had no raw metadata.
      for (let index = 0; index < advancedAssets.length; index += 1) {
        if (advancedAssets[index]) continue;
        advancedAssets[index] = undefined;
      }
    }
    return {
      name: String(rawTheme.name ?? "").trim() || "Tema importado",
      theme: {
        background,
        overlay: Math.max(0, Math.min(80, Number(rawTheme.overlay) || 0)),
        blur: Math.max(0, Math.min(24, Number(rawTheme.blur) || 0)),
        fit: rawTheme.fit === "contain" ? "contain" : "cover",
        position: String(rawTheme.position ?? "center").slice(0, 24),
        ...(rawTheme.palette && typeof rawTheme.palette === "object"
          ? { palette: rawTheme.palette }
          : {}),
        advanced,
        soundPackId: rawTheme.soundPackId ?? null,
        soundOverrides,
      },
      backgroundAsset,
      soundAssets,
      advancedAssets,
    };
  }

  return {
    name: String(rawTheme.name ?? "").trim() || "Tema importado",
    theme: {
      background,
      overlay: Math.max(0, Math.min(80, Number(rawTheme.overlay) || 0)),
      blur: Math.max(0, Math.min(24, Number(rawTheme.blur) || 0)),
      fit: rawTheme.fit === "contain" ? "contain" : "cover",
      position: String(rawTheme.position ?? "center").slice(0, 24),
      ...(rawTheme.palette && typeof rawTheme.palette === "object"
        ? { palette: rawTheme.palette }
        : {}),
      soundPackId: rawTheme.soundPackId ?? null,
      soundOverrides,
    },
    backgroundAsset,
    soundAssets,
    advancedAssets: [],
  };
}

function findManifest(entries) {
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
    let parsed;
    try {
      parsed = JSON.parse(textDecoder.decode(bytes));
    } catch {
      continue;
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.format === "vertice-theme" &&
      parsed.theme &&
      typeof parsed.theme === "object"
    )
      return { path, parsed };
  }
  return null;
}

function importRepositoryZip(entries) {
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
  const readEntry = (relative) => {
    for (const candidate of resolveZipPath(baseDir, relative)) {
      if (entries.has(candidate)) return entries.get(candidate);
    }
    return null;
  };
  const css = textDecoder.decode(entries.get(stylesPath));
  const indexBytes = readEntry("index.json");
  let index = {};
  if (indexBytes) {
    try {
      const parsed = JSON.parse(textDecoder.decode(indexBytes));
      if (parsed && typeof parsed === "object") index = parsed;
    } catch {
      /* use defaults */
    }
  }
  const imagesManifest = Array.isArray(index.images)
    ? index.images.slice().sort((a, b) => Number(a?.index || 0) - Number(b?.index || 0))
    : [];
  const assets = [];
  const advancedAssets = [];
  for (let position = 0; position < imagesManifest.length; position += 1) {
    const image = imagesManifest[position];
    const file = normalizeZipPath(String(image?.file ?? ""));
    if (!file) {
      assets.push(cleanAssetEntry({}, position));
      continue;
    }
    const bytes = readEntry(file);
    if (!bytes) throw new Error(`Imagem ausente no ZIP: ${file}`);
    const name =
      String(image?.name ?? "").trim() ||
      file.split("/").pop() ||
      `image-${position + 1}`;
    const mime = imageMime(image?.mime, file);
    assets.push(
      cleanAssetEntry({ name, mime, size: bytes.length }, position),
    );
    advancedAssets[position] = { bytes, mime, name };
  }
  const soundOverrides = {};
  const soundAssets = {};
  const soundsManifest = Array.isArray(index.sounds) ? index.sounds : [];
  for (const sound of soundsManifest) {
    if (sound?.kind !== "custom") continue;
    const slot = String(sound.slot ?? "");
    if (!SOUND_SLOTS.includes(slot)) continue;
    const file = normalizeZipPath(String(sound.file ?? ""));
    if (!file) continue;
    const bytes = readEntry(file);
    if (!bytes) throw new Error(`Som ausente no ZIP: ${file}`);
    const name =
      String(sound.name ?? "").trim() || file.split("/").pop() || `${slot}.mp3`;
    const mime = audioMime(sound.mime, file);
    soundAssets[slot] = { bytes, mime, name };
  }
  return {
    name:
      typeof index.name === "string" && index.name.trim()
        ? index.name.trim()
        : "Tema importado",
    theme: {
      background: { kind: "solid", color: "#101312" },
      overlay: 0,
      blur: 0,
      fit: "cover",
      position: "center",
      advanced: {
        css,
        motion: typeof index.motion === "string" ? index.motion : "fade",
        ...(typeof index.profile === "string" && index.profile
          ? { profile: index.profile }
          : {}),
        ...(typeof index.colorway === "string" && index.colorway
          ? { colorway: index.colorway }
          : {}),
        ...(assets.length ? { assets } : {}),
      },
      soundPackId: null,
      soundOverrides,
    },
    backgroundAsset: null,
    soundAssets,
    advancedAssets,
  };
}

async function fromZip(bytes) {
  const entries = await readZip(bytes);
  const manifest = findManifest(entries);
  if (manifest) {
    const baseDir = manifest.path.includes("/")
      ? manifest.path.slice(0, manifest.path.lastIndexOf("/") + 1)
      : "";
    return importManifest(manifest.parsed, (file) => {
      for (const candidate of resolveZipPath(baseDir, file)) {
        if (entries.has(candidate)) return entries.get(candidate);
      }
      return null;
    });
  }
  const repository = importRepositoryZip(entries);
  if (repository) return repository;
  throw new Error("Este arquivo não é um tema do Vértice.");
}

export async function parseThemePackage(bytes) {
  const data =
    bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  if (!data.length) throw new Error("Arquivo de tema vazio.");
  let result;
  if (isZipData(data)) {
    result = await fromZip(data);
  } else {
    let parsed;
    try {
      parsed = JSON.parse(textDecoder.decode(data));
    } catch {
      throw new Error("Este arquivo não é um tema do Vértice.");
    }
    result = importManifest(parsed, () => null);
  }
  // Inline Base64 images in advanced CSS are left to the store; they are
  // accepted by cleanAdvancedTheme and can be converted in the modal later.
  return result;
}

export { ASSET_REFERENCE, INLINE_IMAGE };
