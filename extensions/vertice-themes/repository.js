// Repository of themes used by the VS Code extension. Each theme is a folder
// with styles.vertice-theme, images/, sounds/ and index.json. All writes are
// atomic (temporary file in the same folder + rename).
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const {
  MAX_IMAGE_BYTES,
  MAX_GIF_BYTES,
  MAX_SOUND_BYTES,
  SOUND_SLOTS,
  IMAGE_MIME,
  IMAGE_MIME_BY_EXT,
  AUDIO_MIME,
  AUDIO_MIME_BY_EXT,
  ADVANCED_THEME_MOTIONS,
  ADVANCED_THEME_PROFILES,
  ADVANCED_THEME_COLORWAYS,
  ASSET_REFERENCE,
  ASSET_ID,
  cleanName,
  cleanMime,
  extensionOf,
  imageMimeFromName,
  imageExtFor,
  audioMimeFromName,
  audioExtFor,
  imageLimit,
  validateAdvancedCss,
} = require("./lib/rules");

let tempCounter = 0;

const DEFAULT_REPO_DIR = "~/VerticeThemes";

function resolveRepoPath(configured, homedir = os.homedir()) {
  const raw = String(configured ?? "").trim() || DEFAULT_REPO_DIR;
  if (raw === "~") return homedir;
  if (raw.startsWith("~/") || raw.startsWith("~\\"))
    return path.resolve(homedir, raw.slice(2));
  return path.resolve(raw);
}

function slugify(name) {
  const text = String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return text || "tema";
}

function shortId(themeId) {
  const raw = String(themeId ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  const tail = raw.includes("theme") ? raw.slice(raw.lastIndexOf("theme") + 5) : raw;
  return (tail || raw || "tema").slice(0, 8);
}

function defaultsFolderName(themeId) {
  const safe = String(themeId ?? "")
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .slice(0, 120);
  return safe || "theme";
}

function writeFileAtomic(file, data) {
  mkdirp(path.dirname(file));
  const temp = `${file}.${process.pid}.${Date.now()}.${tempCounter++}.tmp`;
  try {
    fs.writeFileSync(temp, data);
    fs.renameSync(temp, file);
  } catch (error) {
    try {
      fs.rmSync(temp, { force: true });
    } catch {
      /* ignore cleanup failure */
    }
    throw error;
  }
}

function mkdirp(folder) {
  fs.mkdirSync(folder, { recursive: true });
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file, value) {
  writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`);
}

function decodeBase64(value) {
  const text = String(value ?? "").replace(/^data:[^,]*;base64,/i, "").replace(/\s+/g, "");
  if (!text) return null;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 === 1) return null;
  try {
    return Buffer.from(text, "base64");
  } catch {
    return null;
  }
}

function cleanAssetId(value) {
  const text = String(value ?? "").trim();
  return ASSET_ID.test(text) ? text : randomUUID();
}

function normalizeIndex(input, themeIdFallback = "") {
  const parsed = input && typeof input === "object" ? input : {};
  const images = Array.isArray(parsed.images)
    ? parsed.images
        .filter((entry) => entry && typeof entry === "object")
        .map((entry, position) => ({
          index: Number.isInteger(entry.index) ? entry.index : position,
          file: String(entry.file ?? "").replace(/^\/+/, ""),
          assetId: String(entry.assetId ?? ""),
          name: cleanName(entry.name ?? path.basename(String(entry.file ?? "")), "file"),
          mime: cleanMime(entry.mime),
          size: Math.max(0, Number(entry.size) || 0),
        }))
        .sort((a, b) => a.index - b.index)
        .map((entry, index) => ({ ...entry, index }))
    : [];
  const sounds = Array.isArray(parsed.sounds)
    ? parsed.sounds
        .filter((entry) => entry && SOUND_SLOTS.includes(entry.slot))
        .map((entry) => ({
          slot: entry.slot,
          file: String(entry.file ?? "").replace(/^\/+/, ""),
          kind: entry.kind === "custom" ? "custom" : "default",
          ...(entry.kind === "custom" && entry.assetId
            ? { assetId: String(entry.assetId) }
            : {}),
          name: cleanName(entry.name ?? path.basename(String(entry.file ?? "")), "sound"),
          mime: cleanMime(entry.mime),
          size: Math.max(0, Number(entry.size) || 0),
        }))
    : [];
  return {
    version: 1,
    themeId: String(parsed.themeId ?? themeIdFallback),
    name: cleanName(parsed.name ?? "Tema", "Tema", 48),
    motion: ADVANCED_THEME_MOTIONS.includes(parsed.motion)
      ? parsed.motion
      : "fade",
    ...(ADVANCED_THEME_PROFILES.includes(parsed.profile)
      ? { profile: parsed.profile }
      : {}),
    ...(ADVANCED_THEME_COLORWAYS.includes(parsed.colorway)
      ? { colorway: parsed.colorway }
      : {}),
    revision: Math.max(1, Number(parsed.revision) || 1),
    images,
    sounds,
  };
}

function bumpRevision(index) {
  index.revision = Math.max(1, Number(index.revision) || 1) + 1;
  return index.revision;
}

function ensureRepo(repoDir, options = {}) {
  mkdirp(repoDir);
  const vscodeDir = path.join(repoDir, ".vscode");
  mkdirp(vscodeDir);

  const settingsFile = path.join(vscodeDir, "settings.json");
  const currentSettings = readJson(settingsFile, null);
  const settings =
    currentSettings &&
    typeof currentSettings === "object" &&
    !Array.isArray(currentSettings)
      ? { ...currentSettings }
      : {};
  const associations =
    settings["files.associations"] &&
    typeof settings["files.associations"] === "object"
      ? { ...settings["files.associations"] }
      : {};
  let settingsChanged = false;
  if (associations["*.vertice-theme"] !== "css") {
    associations["*.vertice-theme"] = "css";
    settingsChanged = true;
  }
  if (
    !settings["files.associations"] ||
    JSON.stringify(settings["files.associations"]) !== JSON.stringify(associations)
  ) {
    settings["files.associations"] = associations;
    settingsChanged = true;
  }
  if (settingsChanged || !fs.existsSync(settingsFile))
    writeJsonAtomic(settingsFile, settings);

  if (options.mcpScriptPath) {
    const mcpFile = path.join(vscodeDir, "mcp.json");
    const current = readJson(mcpFile, null);
    const mcp =
      current && typeof current === "object" && !Array.isArray(current)
        ? { ...current, servers: { ...(current.servers ?? {}) } }
        : { servers: {} };
    mcp.servers["vertice-themes"] = {
      type: "stdio",
      command: options.nodePath || "node",
      args: [path.resolve(options.mcpScriptPath), "--repo", path.resolve(repoDir)],
    };
    const serialized = `${JSON.stringify(mcp, null, 2)}\n`;
    let previous = "";
    try {
      previous = fs.readFileSync(mcpFile, "utf8");
    } catch {
      /* new file */
    }
    if (previous !== serialized) writeFileAtomic(mcpFile, serialized);
  }

  const editorDir = path.join(repoDir, ".vertice-editor");
  mkdirp(path.join(editorDir, "defaults"));
  const markerFile = path.join(editorDir, "repo.json");
  if (!fs.existsSync(markerFile))
    writeJsonAtomic(markerFile, {
      version: 1,
      themesRepo: true,
      createdAt: new Date().toISOString(),
    });
  return { repoDir, settingsFile, settings };
}

function listThemes(repoDir) {
  const themes = [];
  let entries;
  try {
    entries = fs.readdirSync(repoDir, { withFileTypes: true });
  } catch {
    return themes;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    const dir = path.join(repoDir, entry.name);
    const indexFile = path.join(dir, "index.json");
    const parsed = readJson(indexFile, null);
    if (!parsed || typeof parsed !== "object" || !parsed.themeId) continue;
    themes.push({
      dir,
      folder: entry.name,
      index: normalizeIndex(parsed, parsed.themeId),
    });
  }
  themes.sort((a, b) => a.folder.localeCompare(b.folder));
  return themes;
}

function findTheme(repoDir, themeId) {
  return listThemes(repoDir).find((item) => item.index.themeId === themeId) ?? null;
}

function readIndex(themeDir) {
  const parsed = readJson(path.join(themeDir, "index.json"), null);
  if (!parsed || typeof parsed !== "object")
    throw new Error("index.json inválido ou ausente.");
  return normalizeIndex(parsed, parsed.themeId);
}

function writeIndex(themeDir, index) {
  const normalized = normalizeIndex(index, index?.themeId ?? "");
  writeJsonAtomic(path.join(themeDir, "index.json"), normalized);
  return normalized;
}

function stylesPath(themeDir) {
  return path.join(themeDir, "styles.vertice-theme");
}

function readThemeCss(themeDir) {
  try {
    return fs.readFileSync(stylesPath(themeDir), "utf8");
  } catch {
    return "";
  }
}

function uniqueFileName(wanted, used) {
  const base = cleanName(wanted, "file");
  const ext = extensionOf(base);
  const stem = ext ? base.slice(0, -(ext.length + 1)) : base;
  let candidate = base;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = ext ? `${stem}-${counter}.${ext}` : `${stem}-${counter}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function normalizeThemeFileName(name, mime, kind) {
  const base = cleanName(name, kind === "image" ? "image" : "sound");
  const ext = extensionOf(base);
  if (kind === "image") {
    if (!IMAGE_MIME_BY_EXT[ext]) return `${base}.${imageExtFor(mime, base)}`;
    return base;
  }
  if (!AUDIO_MIME_BY_EXT[ext]) return `${base}.${audioExtFor(mime, base)}`;
  return base;
}

function createThemeFolder(repoDir, snapshot, options = {}) {
  if (!snapshot || typeof snapshot !== "object")
    throw new Error("Snapshot do tema inválido.");
  const themeId = String(snapshot.themeId ?? "").trim();
  if (!themeId) throw new Error("Snapshot sem themeId.");
  const existing = findTheme(repoDir, themeId);
  if (existing && !options.overwrite) {
    return { dir: existing.dir, index: existing.index, created: false };
  }

  const baseFolder =
    options.folderName ||
    `${slugify(snapshot.name || "tema")}-${shortId(themeId)}`;
  let folderName = baseFolder;
  let counter = 2;
  while (
    fs.existsSync(path.join(repoDir, folderName)) &&
    (!existing || path.basename(existing.dir) !== folderName)
  ) {
    folderName = `${baseFolder}-${counter++}`;
  }
  const dir = path.join(repoDir, folderName);
  const imagesDir = path.join(dir, "images");
  const soundsDir = path.join(dir, "sounds");
  mkdirp(imagesDir);
  mkdirp(soundsDir);

  const rawImages = Array.isArray(snapshot.images)
    ? [...snapshot.images].sort(
        (a, b) => (Number(a?.index) || 0) - (Number(b?.index) || 0),
      )
    : [];
  if (rawImages.length > 128) throw new Error("Limite de 128 imagens por tema.");
  const usedImageNames = new Set();
  const images = [];
  for (const [position, asset] of rawImages.entries()) {
    if (!asset || typeof asset !== "object")
      throw new Error(`Imagem inválida no índice ${position}.`);
    const declaredName = cleanName(asset.name || `image-${position + 1}`, "image");
    const mime = imageMimeFromName(declaredName, asset.mime);
    if (!mime) throw new Error(`Tipo de imagem não suportado: ${declaredName}`);
    const bytes = decodeBase64(asset.dataBase64);
    if (!bytes || !bytes.length)
      throw new Error(`Conteúdo ausente para a imagem ${declaredName}.`);
    const limit = imageLimit(mime);
    if (bytes.length > limit)
      throw new Error(`Imagem grande demais: ${declaredName}.`);
    const withExt = normalizeThemeFileName(declaredName, mime, "image");
    const diskName = uniqueFileName(withExt, usedImageNames);
    writeFileAtomic(path.join(imagesDir, diskName), bytes);
    images.push({
      index: position,
      file: `images/${diskName}`,
      assetId: cleanAssetId(asset.assetId || asset.id),
      name: declaredName.slice(0, 160),
      mime,
      size: bytes.length,
    });
  }

  const rawSounds = Array.isArray(snapshot.sounds) ? snapshot.sounds : [];
  const defaults = Array.isArray(snapshot.soundDefaults)
    ? snapshot.soundDefaults
    : [];
  const soundBySlot = new Map();
  for (const entry of rawSounds)
    if (entry?.slot && SOUND_SLOTS.includes(entry.slot))
      soundBySlot.set(entry.slot, entry);
  for (const entry of defaults)
    if (entry?.slot && SOUND_SLOTS.includes(entry.slot) && !soundBySlot.has(entry.slot))
      soundBySlot.set(entry.slot, { ...entry, kind: "default" });

  const sounds = [];
  for (const slot of SOUND_SLOTS) {
    const asset = soundBySlot.get(slot);
    if (!asset)
      throw new Error(`Som padrão ausente para o slot ${slot}.`);
    const declaredName = cleanName(asset.name || `${slot}.mp3`, `${slot}.mp3`);
    const mime = audioMimeFromName(declaredName, asset.mime);
    if (!mime) throw new Error(`Tipo de som não suportado: ${declaredName}`);
    const bytes = decodeBase64(asset.dataBase64);
    if (!bytes || !bytes.length)
      throw new Error(`Conteúdo ausente para o som ${slot}.`);
    if (bytes.length > MAX_SOUND_BYTES)
      throw new Error(`Som grande demais: ${declaredName}.`);
    const ext = audioExtFor(mime, declaredName);
    const diskName = `${slot}.${ext}`;
    writeFileAtomic(path.join(soundsDir, diskName), bytes);
    const kind = asset.kind === "custom" ? "custom" : "default";
    sounds.push({
      slot,
      file: `sounds/${diskName}`,
      kind,
      ...(kind === "custom" ? { assetId: cleanAssetId(asset.assetId) } : {}),
      name: declaredName.slice(0, 160),
      mime,
      size: bytes.length,
    });
  }

  const css = typeof snapshot.css === "string" ? snapshot.css : "";
  const validation = validateAdvancedCss(css, images.length);
  if (!validation.ok) {
    const detail = validation.diagnostics[0]?.message ?? "CSS inválido.";
    throw new Error(detail);
  }
  writeFileAtomic(stylesPath(dir), css);

  const index = normalizeIndex(
    {
      version: 1,
      themeId,
      name: snapshot.name || "Tema",
      motion: snapshot.motion,
      profile: snapshot.profile,
      colorway: snapshot.colorway,
      revision: Number(snapshot.revision) || 1,
      images,
      sounds,
    },
    themeId,
  );
  writeIndex(dir, index);
  return { dir, index, created: true };
}

function rewriteCssReferences(css, mapping) {
  const input = String(css ?? "");
  if (!/url\(\s*(["']?)\[\d+\]\1\s*\)/i.test(input)) return input;
  return input.replace(ASSET_REFERENCE, (full, _quote, raw) => {
    const oldIndex = Number(raw);
    const next =
      typeof mapping === "function"
        ? mapping(oldIndex)
        : mapping instanceof Map
          ? mapping.get(oldIndex)
          : mapping?.[oldIndex];
    if (next === null) return "none";
    if (next === undefined) return full;
    if (!Number.isInteger(next) || next < 0) return full;
    return next === oldIndex ? full : `url([${next}])`;
  });
}

const INLINE_IMAGE_DATA_URL =
  /url\(\s*(["']?)data:image\/(png|jpeg|jpg|webp|avif|gif);base64,([a-z0-9+/=\s]+?)\1\s*\)/gi;

function inlineImageInfo(rawMime) {
  const normalized =
    String(rawMime ?? "").trim().toLowerCase() === "jpg"
      ? "jpeg"
      : String(rawMime ?? "").trim().toLowerCase();
  return {
    mime: `image/${normalized}`,
    extension: normalized === "jpeg" ? "jpg" : normalized,
  };
}

function extractInlineImages(themeDir, inputIndex, cssText) {
  const index = inputIndex
    ? normalizeIndex(inputIndex, inputIndex.themeId)
    : readIndex(themeDir);
  const inputCss = typeof cssText === "string" ? cssText : readThemeCss(themeDir);
  const matches = [...inputCss.matchAll(INLINE_IMAGE_DATA_URL)];
  if (!matches.length)
    return {
      ok: true,
      changed: false,
      index,
      css: inputCss,
      extracted: 0,
      replaced: 0,
      entries: [],
      errors: [],
    };

  const entries = index.images.map((entry) => ({ ...entry }));
  const usedFiles = new Set(entries.map((entry) => normalizeRelative(entry.file)));
  const indexByData = new Map();
  const planned = [];
  const errors = [];
  let replaced = 0;
  let counter = 1;

  for (const match of matches) {
    const { mime, extension } = inlineImageInfo(match[2]);
    const data = String(match[3] ?? "").replace(/\s+/g, "");
    const key = `${mime};${data}`;
    if (!indexByData.has(key)) {
      const bytes = decodeBase64(data);
      if (!bytes || !bytes.length) {
        errors.push({
          code: "invalid-image",
          message: "Uma imagem Base64 do CSS é inválida.",
        });
        continue;
      }
      if (bytes.length > imageLimit(mime)) {
        errors.push({
          code: "too-large",
          message: "Imagem Base64 grande demais (máximo 30 MB).",
        });
        continue;
      }
      let fileName;
      do {
        fileName = `inline-${counter}.${extension}`;
        counter += 1;
      } while (usedFiles.has(`images/${fileName}`));
      const relative = `images/${fileName}`;
      usedFiles.add(relative);
      const position = entries.length;
      entries.push({
        index: position,
        file: relative,
        assetId: randomUUID(),
        name: fileName,
        mime,
        size: bytes.length,
      });
      planned.push({ relative, bytes });
      indexByData.set(key, position);
    }
    replaced += 1;
  }

  if (errors.length)
    return {
      ok: false,
      changed: false,
      index,
      css: inputCss,
      extracted: 0,
      replaced: 0,
      entries: [],
      errors,
    };

  const nextCss = inputCss.replace(
    INLINE_IMAGE_DATA_URL,
    (full, _quote, rawMime, data) => {
      const { mime } = inlineImageInfo(rawMime);
      const key = `${mime};${String(data ?? "").replace(/\s+/g, "")}`;
      const position = indexByData.get(key);
      return position === undefined ? full : `url([${position}])`;
    },
  );

  const validation = validateAdvancedCss(nextCss, entries.length);
  if (!validation.ok)
    return {
      ok: false,
      changed: false,
      index,
      css: inputCss,
      extracted: 0,
      replaced: 0,
      entries: [],
      errors: validation.diagnostics.map((item) => ({
        code: item.code || "invalid-css",
        message: item.message,
      })),
      diagnostics: validation.diagnostics,
    };

  const written = [];
  try {
    for (const item of planned) {
      writeFileAtomic(path.join(themeDir, item.relative), item.bytes);
      written.push(item.relative);
    }
    index.images = entries.map((entry, position) => ({
      ...entry,
      index: position,
    }));
    bumpRevision(index);
    writeIndex(themeDir, index);
  } catch (error) {
    for (const relative of written) {
      try {
        fs.rmSync(path.join(themeDir, relative), { force: true });
      } catch {
        /* ignore cleanup failure */
      }
    }
    return {
      ok: false,
      changed: false,
      index: inputIndex
        ? normalizeIndex(inputIndex, inputIndex.themeId)
        : readIndex(themeDir),
      css: inputCss,
      extracted: 0,
      replaced: 0,
      entries: [],
      errors: [
        {
          code: "write-failed",
          message: String(error?.message || error),
        },
      ],
    };
  }

  return {
    ok: true,
    changed: true,
    index,
    css: nextCss,
    extracted: planned.length,
    replaced,
    entries: entries.slice(-planned.length),
    errors: [],
  };
}

function scanImages(themeDir) {
  const imagesDir = path.join(themeDir, "images");
  const valid = [];
  const errors = [];
  let entries;
  try {
    entries = fs.readdirSync(imagesDir, { withFileTypes: true });
  } catch {
    return { valid, errors };
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) continue;
    if (
      entry.name.startsWith(".") ||
      entry.name.endsWith(".tmp") ||
      entry.name.endsWith("~")
    )
      continue;
    const mime = IMAGE_MIME_BY_EXT[extensionOf(entry.name)];
    const relative = `images/${entry.name}`;
    const full = path.join(imagesDir, entry.name);
    if (!mime) {
      errors.push({
        code: "invalid-image",
        file: relative,
        message: `Formato de imagem não suportado: ${entry.name}. Use PNG, JPEG, WebP, AVIF ou GIF.`,
      });
      continue;
    }
    let size = 0;
    try {
      size = fs.statSync(full).size;
    } catch {
      continue;
    }
    if (!size) {
      errors.push({
        code: "empty-image",
        file: relative,
        message: `Imagem vazia: ${entry.name}.`,
      });
      continue;
    }
    if (size > imageLimit(mime)) {
      errors.push({
        code: "too-large",
        file: relative,
        message: `Imagem grande demais (máximo 30 MB): ${entry.name}.`,
      });
      continue;
    }
    valid.push({
      file: relative,
      path: full,
      name: entry.name,
      mime,
      size,
    });
  }
  return { valid, errors };
}

function normalizeRelative(file) {
  return String(file ?? "").replace(/\\/g, "/").replace(/^\.\//, "");
}

function reconcileImages(themeDir, inputIndex, options = {}) {
  const index = inputIndex ? normalizeIndex(inputIndex, inputIndex.themeId) : readIndex(themeDir);
  const previous = index.images.map((entry) => ({
    ...entry,
    file: normalizeRelative(entry.file),
  }));
  const scan = scanImages(themeDir);
  const errors = [...scan.errors];
  const validByFile = new Map(scan.valid.map((item) => [item.file, item]));
  const changedFiles = new Set(
    Array.from(options.changedFiles ?? []).map((file) => normalizeRelative(file)),
  );

  const oldToNew = new Map();
  const removedIndexes = [];
  const kept = [];
  const added = [];
  const updated = [];

  for (const [oldIndex, entry] of previous.entries()) {
    const meta = validByFile.get(entry.file);
    if (!meta) {
      oldToNew.set(oldIndex, null);
      removedIndexes.push(oldIndex);
      continue;
    }
    const newIndex = kept.length;
    oldToNew.set(oldIndex, newIndex);
    const contentChanged = changedFiles.has(entry.file);
    let assetId = entry.assetId;
    if (!ASSET_ID.test(String(assetId ?? "")) || contentChanged) {
      assetId = randomUUID();
      updated.push({ index: newIndex, file: entry.file });
    }
    kept.push({
      index: newIndex,
      file: entry.file,
      assetId,
      name: entry.name || meta.name,
      mime: meta.mime,
      size: meta.size,
    });
  }

  const previousFiles = new Set(previous.map((entry) => entry.file));
  for (const meta of scan.valid) {
    if (previousFiles.has(meta.file)) continue;
    const newIndex = kept.length;
    kept.push({
      index: newIndex,
      file: meta.file,
      assetId: randomUUID(),
      name: meta.name,
      mime: meta.mime,
      size: meta.size,
    });
    added.push({ index: newIndex, file: meta.file });
  }

  const reindexed = kept.some((entry, position) => {
    const old = previous[position];
    return !old || old.file !== entry.file;
  });
  const removed = removedIndexes.length > 0;
  const metadataChanged =
    updated.length > 0 ||
    kept.length !== previous.length ||
    kept.some((entry, position) => {
      const old = previous[position];
      return (
        old &&
        (old.file !== entry.file ||
          old.assetId !== entry.assetId ||
          old.name !== entry.name ||
          old.mime !== entry.mime ||
          old.size !== entry.size)
      );
    });
  const changed = removed || reindexed || metadataChanged || added.length > 0;

  let css = options.cssText;
  let cssChanged = false;
  let writtenCss = false;
  if (removed || reindexed) {
    const currentCss =
      css !== undefined ? String(css) : readThemeCss(themeDir);
    const nextCss = rewriteCssReferences(currentCss, oldToNew);
    if (nextCss !== currentCss) {
      cssChanged = true;
      css = nextCss;
      if (options.writeCss !== false) {
        writeFileAtomic(stylesPath(themeDir), nextCss);
        writtenCss = true;
      }
    } else {
      css = currentCss;
    }
  }

  if (changed) {
    index.images = kept;
    if (options.bumpRevision !== false) bumpRevision(index);
    if (options.writeIndex !== false) writeIndex(themeDir, index);
  } else {
    index.images = kept;
  }

  return {
    index,
    changed,
    cssChanged,
    css: css !== undefined ? css : readThemeCss(themeDir),
    writtenCss,
    added,
    updated,
    removed: removedIndexes,
    reindexed,
    errors,
    images: index.images,
  };
}

function renameImage(themeDir, inputIndex, oldFile, newFile) {
  const index = inputIndex ? normalizeIndex(inputIndex, inputIndex.themeId) : readIndex(themeDir);
  const oldRel = normalizeRelative(oldFile);
  const newRel = normalizeRelative(newFile);
  const entry = index.images.find((item) => item.file === oldRel);
  if (!entry) return { index, changed: false, entry: null };
  if (!newRel.startsWith("images/") || newRel.slice("images/".length).includes("/"))
    return { index, changed: false, entry: null, error: "Caminho de imagem inválido." };
  const baseName = newRel.slice("images/".length);
  if (
    baseName.startsWith(".") ||
    baseName.endsWith(".tmp") ||
    baseName.endsWith("~")
  )
    return { index, changed: false, entry: null, error: "Nome de imagem inválido." };
  const mime = IMAGE_MIME_BY_EXT[extensionOf(baseName)];
  if (!mime)
    return {
      index,
      changed: false,
      entry: null,
      error: "Formato de imagem não suportado.",
    };
  const collision = index.images.find(
    (item) => item.file === newRel && item !== entry,
  );
  if (collision)
    return {
      index,
      changed: false,
      entry: null,
      error: `Já existe uma imagem chamada ${baseName}.`,
    };
  let size = entry.size;
  try {
    size = fs.statSync(path.join(themeDir, newRel)).size;
  } catch {
    /* keep previous size */
  }
  if (size > imageLimit(mime))
    return {
      index,
      changed: false,
      entry: null,
      error: "Imagem grande demais (máximo 30 MB).",
    };
  entry.file = newRel;
  entry.name = baseName;
  entry.mime = mime;
  entry.size = size;
  bumpRevision(index);
  writeIndex(themeDir, index);
  return { index, changed: true, entry };
}

function removeImage(themeDir, inputIndex, target, options = {}) {
  const index = inputIndex ? normalizeIndex(inputIndex, inputIndex.themeId) : readIndex(themeDir);
  let entry;
  if (typeof target === "number") {
    entry = index.images[target];
  } else {
    const text = String(target ?? "");
    entry = index.images.find(
      (item) =>
        item.file === normalizeRelative(text) ||
        item.name === text ||
        path.basename(item.file) === text,
    );
  }
  if (!entry)
    return {
      index,
      changed: false,
      cssChanged: false,
      css: readThemeCss(themeDir),
      added: [],
      updated: [],
      removed: [],
      reindexed: false,
      errors: [{ code: "not-found", message: "Imagem não encontrada." }],
      images: index.images,
    };
  try {
    fs.rmSync(path.join(themeDir, entry.file), { force: true });
  } catch {
    /* already absent */
  }
  const result = reconcileImages(themeDir, index, options);
  return { ...result, removedFile: entry.file };
}

function scanSounds(themeDir) {
  const soundsDir = path.join(themeDir, "sounds");
  const bySlot = new Map();
  const errors = [];
  let entries;
  try {
    entries = fs.readdirSync(soundsDir, { withFileTypes: true });
  } catch {
    return { bySlot, errors };
  }
  const slotByLower = new Map(SOUND_SLOTS.map((slot) => [slot.toLowerCase(), slot]));
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) continue;
    if (
      entry.name.startsWith(".") ||
      entry.name.endsWith(".tmp") ||
      entry.name.endsWith("~")
    )
      continue;
    const relative = `sounds/${entry.name}`;
    const ext = extensionOf(entry.name);
    const mime = AUDIO_MIME_BY_EXT[ext];
    const base = ext ? entry.name.slice(0, -(ext.length + 1)) : entry.name;
    const slot = slotByLower.get(base.toLowerCase());
    if (!slot || !mime) {
      errors.push({
        code: "invalid-sound",
        file: relative,
        message: `Nome/formato de som inválido: ${entry.name}. Use <slot>.mp3, .ogg, .wav, .webm ou .m4a.`,
      });
      continue;
    }
    let size = 0;
    try {
      size = fs.statSync(path.join(soundsDir, entry.name)).size;
    } catch {
      continue;
    }
    if (!size) {
      errors.push({
        code: "empty-sound",
        file: relative,
        slot,
        message: `Som vazio: ${entry.name}.`,
      });
      continue;
    }
    if (size > MAX_SOUND_BYTES) {
      errors.push({
        code: "too-large",
        file: relative,
        slot,
        message: `Som grande demais (máximo 2 MB): ${entry.name}.`,
      });
      continue;
    }
    const list = bySlot.get(slot) ?? [];
    list.push({
      slot,
      file: relative,
      name: entry.name,
      mime,
      size,
    });
    bySlot.set(slot, list);
  }
  for (const [slot, list] of bySlot.entries()) {
    if (list.length > 1) {
      errors.push({
        code: "duplicate-slot",
        slot,
        files: list.map((item) => item.file),
        message: `Há mais de um arquivo para o som ${slot}. Mantenha apenas um.`,
      });
    }
  }
  return { bySlot, errors };
}

function defaultNormalizer(defaults) {
  if (!defaults) return () => null;
  if (defaults instanceof Map) return (slot) => defaults.get(slot) ?? null;
  return (slot) => defaults[slot] ?? null;
}

function reconcileSounds(themeDir, inputIndex, options = {}) {
  const index = inputIndex ? normalizeIndex(inputIndex, inputIndex.themeId) : readIndex(themeDir);
  const previous = new Map((index.sounds ?? []).map((entry) => [entry.slot, entry]));
  const scan = scanSounds(themeDir);
  const errors = [...scan.errors];
  const changedFiles = new Set(
    Array.from(options.changedFiles ?? []).map((file) => normalizeRelative(file)),
  );
  const getDefault = defaultNormalizer(options.defaults);
  const changedSlots = [];
  const restored = [];
  let changed = false;
  const nextSounds = [];

  for (const slot of SOUND_SLOTS) {
    const existing = previous.get(slot);
    const list = scan.bySlot.get(slot) ?? [];
    if (list.length > 1) {
      if (existing) nextSounds.push(existing);
      continue;
    }
    if (list.length === 1) {
      const meta = list[0];
      const contentChanged =
        changedFiles.has(meta.file) ||
        (existing && existing.file === meta.file && existing.size !== meta.size);
      if (existing && existing.file === meta.file && !contentChanged) {
        const kind = existing.kind === "custom" ? "custom" : "default";
        const entry = {
          slot,
          file: meta.file,
          kind,
          ...(kind === "custom"
            ? { assetId: cleanAssetId(existing.assetId) }
            : {}),
          name: existing.name || meta.name,
          mime: meta.mime,
          size: meta.size,
        };
        if (kind === "custom" && !ASSET_ID.test(String(existing.assetId ?? "")))
          changed = true;
        if (!existing.assetId && kind === "custom") changed = true;
        if (
          existing.kind !== kind ||
          existing.name !== entry.name ||
          existing.mime !== entry.mime ||
          existing.size !== entry.size ||
          (kind === "custom" && existing.assetId !== entry.assetId)
        )
          changed = true;
        nextSounds.push(entry);
        continue;
      }
      const entry = {
        slot,
        file: meta.file,
        kind: "custom",
        assetId: randomUUID(),
        name: meta.name,
        mime: meta.mime,
        size: meta.size,
      };
      nextSounds.push(entry);
      changed = true;
      changedSlots.push({ slot, reason: existing ? "replaced" : "added" });
      continue;
    }

    // No valid file for an existing slot: restore the default when known.
    const fallback = getDefault(slot);
    if (fallback) {
      const declaredName = cleanName(
        fallback.name || fallback.file || `${slot}.mp3`,
        `${slot}.mp3`,
      );
      const mime = audioMimeFromName(declaredName, fallback.mime);
      const bytes = Buffer.isBuffer(fallback.bytes)
        ? fallback.bytes
        : fallback.bytes instanceof Uint8Array
          ? Buffer.from(fallback.bytes)
          : decodeBase64(fallback.dataBase64);
      if (!mime || !bytes || !bytes.length) {
        errors.push({
          code: "missing-default",
          slot,
          message: `Som padrão indisponível para o slot ${slot}.`,
        });
        if (existing) nextSounds.push(existing);
        continue;
      }
      if (bytes.length > MAX_SOUND_BYTES) {
        errors.push({
          code: "too-large",
          slot,
          message: `Som padrão grande demais para o slot ${slot}.`,
        });
        if (existing) nextSounds.push(existing);
        continue;
      }
      const ext = audioExtFor(mime, declaredName);
      const fileName = `${slot}.${ext}`;
      const relative = `sounds/${fileName}`;
      writeFileAtomic(path.join(themeDir, relative), bytes);
      const entry = {
        slot,
        file: relative,
        kind: "default",
        name: fallback.name || fileName,
        mime,
        size: bytes.length,
      };
      nextSounds.push(entry);
      restored.push(entry);
      if (
        !existing ||
        existing.file !== relative ||
        existing.kind !== "default" ||
        existing.name !== entry.name ||
        existing.mime !== mime ||
        existing.size !== bytes.length ||
        Boolean(existing.assetId)
      ) {
        changed = true;
        changedSlots.push({ slot, reason: "default" });
      }
      continue;
    }
    if (existing) {
      errors.push({
        code: "missing-sound",
        slot,
        message: `Arquivo de som ausente para o slot ${slot}.`,
      });
      nextSounds.push(existing);
    } else {
      errors.push({
        code: "missing-sound",
        slot,
        message: `Arquivo de som ausente para o slot ${slot}.`,
      });
    }
  }

  const previousList = index.sounds ?? [];
  const orderOrValuesChanged =
    JSON.stringify(previousList) !== JSON.stringify(nextSounds);
  if (orderOrValuesChanged) {
    index.sounds = nextSounds;
    if (changed && options.bumpRevision !== false) bumpRevision(index);
    if (options.writeIndex !== false) writeIndex(themeDir, index);
  } else {
    index.sounds = previousList;
  }

  return {
    index,
    changed,
    errors,
    changedSlots,
    restored,
    sounds: index.sounds,
  };
}

function writeSoundEntry(themeDir, inputIndex, slot, input, options = {}) {
  if (!SOUND_SLOTS.includes(slot))
    throw new Error(`Slot de som desconhecido: ${slot}.`);
  const index = inputIndex ? normalizeIndex(inputIndex, inputIndex.themeId) : readIndex(themeDir);
  const declaredName = cleanName(
    input.name || `${slot}.mp3`,
    `${slot}.mp3`,
  );
  const mime = audioMimeFromName(input.name || declaredName, input.mime);
  const bytes = Buffer.isBuffer(input.bytes)
    ? input.bytes
    : input.bytes instanceof Uint8Array
      ? Buffer.from(input.bytes)
      : decodeBase64(input.dataBase64);
  if (!mime || !AUDIO_MIME.has(mime))
    throw new Error("Formato de som não suportado. Use MP3, OGG, WAV, WebM ou M4A.");
  if (!bytes || !bytes.length) throw new Error("Arquivo de som vazio.");
  if (bytes.length > MAX_SOUND_BYTES) throw new Error("Som grande demais (máximo 2 MB).");
  const ext = audioExtFor(mime, input.name || declaredName);
  const fileName = `${slot}.${ext}`;
  const relative = `sounds/${fileName}`;
  const soundsDir = path.join(themeDir, "sounds");
  mkdirp(soundsDir);
  // A slot can only have one file: remove the previous ones (for example the
  // old default join.wav when the user replaces it with join.mp3).
  try {
    for (const entry of fs.readdirSync(soundsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const base = entry.name.slice(0, Math.max(0, entry.name.lastIndexOf(".")));
      if (base.toLowerCase() === slot.toLowerCase() && entry.name !== fileName)
        fs.rmSync(path.join(soundsDir, entry.name), { force: true });
    }
  } catch {
    /* sounds folder may not exist yet */
  }
  writeFileAtomic(path.join(themeDir, relative), bytes);
  const kind = options.kind === "default" ? "default" : "custom";
  const entry = {
    slot,
    file: relative,
    kind,
    ...(kind === "custom"
      ? { assetId: cleanAssetId(input.assetId) }
      : {}),
    name: cleanName(input.name || fileName, fileName),
    mime,
    size: bytes.length,
  };
  const bySlot = new Map((index.sounds ?? []).map((item) => [item.slot, item]));
  bySlot.set(slot, entry);
  index.sounds = SOUND_SLOTS.filter((name) => bySlot.has(name)).map(
    (name) => bySlot.get(name),
  );
  if (options.bumpRevision !== false) bumpRevision(index);
  if (options.writeIndex !== false) writeIndex(themeDir, index);
  return { index, entry, file: relative };
}

function setSoundFile(themeDir, inputIndex, slot, input, options = {}) {
  return writeSoundEntry(themeDir, inputIndex, slot, input, {
    ...options,
    kind: "custom",
  });
}

function resetSound(themeDir, inputIndex, slot, fallback, options = {}) {
  if (!fallback) throw new Error(`Som padrão indisponível para o slot ${slot}.`);
  return writeSoundEntry(
    themeDir,
    inputIndex,
    slot,
    {
      bytes: fallback.bytes,
      dataBase64: fallback.dataBase64,
      mime: fallback.mime,
      name: fallback.name,
      assetId: undefined,
    },
    { ...options, kind: "default" },
  );
}

function renameSound(themeDir, inputIndex, oldFile, newFile) {
  const index = inputIndex ? normalizeIndex(inputIndex, inputIndex.themeId) : readIndex(themeDir);
  const oldRel = normalizeRelative(oldFile);
  const newRel = normalizeRelative(newFile);
  const oldName = path.basename(oldRel);
  const newName = path.basename(newRel);
  const oldBase = oldName.slice(0, Math.max(0, oldName.lastIndexOf(".")));
  const newBase = newName.slice(0, Math.max(0, newName.lastIndexOf(".")));
  if (oldBase.toLowerCase() !== newBase.toLowerCase())
    return { index, changed: false, entry: null };
  const slot = SOUND_SLOTS.find(
    (name) => name.toLowerCase() === newBase.toLowerCase(),
  );
  if (!slot) return { index, changed: false, entry: null };
  const mime = AUDIO_MIME_BY_EXT[extensionOf(newName)];
  if (!mime)
    return { index, changed: false, entry: null, error: "Formato de som não suportado." };
  if (!newRel.startsWith("sounds/") || newName.includes("/"))
    return { index, changed: false, entry: null, error: "Caminho de som inválido." };
  const entry = index.sounds.find((item) => item.slot === slot);
  if (!entry) return { index, changed: false, entry: null };
  let size = entry.size;
  try {
    size = fs.statSync(path.join(themeDir, newRel)).size;
  } catch {
    /* keep previous size */
  }
  if (size > MAX_SOUND_BYTES)
    return { index, changed: false, entry: null, error: "Som grande demais (máximo 2 MB)." };
  entry.file = newRel;
  entry.name = newName;
  entry.mime = mime;
  entry.size = size;
  bumpRevision(index);
  writeIndex(themeDir, index);
  return { index, changed: true, entry };
}

function writeThemeCss(themeDir, css, inputIndex, options = {}) {
  const text = String(css ?? "");
  const index = inputIndex ? normalizeIndex(inputIndex, inputIndex.themeId) : readIndex(themeDir);
  const validation = validateAdvancedCss(text, index.images.length);
  if (!validation.ok)
    return {
      ok: false,
      diagnostics: validation.diagnostics,
      index,
    };
  writeFileAtomic(stylesPath(themeDir), text);
  if (options.bumpRevision !== false) bumpRevision(index);
  writeIndex(themeDir, index);
  return { ok: true, index, css: text };
}

module.exports = {
  resolveRepoPath,
  slugify,
  shortId,
  defaultsFolderName,
  ensureRepo,
  listThemes,
  findTheme,
  readIndex,
  writeIndex,
  normalizeIndex,
  bumpRevision,
  stylesPath,
  readThemeCss,
  writeThemeCss,
  createThemeFolder,
  rewriteCssReferences,
  extractInlineImages,
  scanImages,
  reconcileImages,
  renameImage,
  removeImage,
  scanSounds,
  reconcileSounds,
  setSoundFile,
  resetSound,
  renameSound,
  decodeBase64,
  cleanAssetId,
  writeFileAtomic,
  readJson,
  writeJsonAtomic,
};
