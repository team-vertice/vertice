// Community visual app packages: a ZIP with a vertice-app.json manifest and
// static files. The server validates everything before storing anything; the
// app runs later inside the same sandboxed iframe as the built-in apps.
import {
  APP_LIMITS,
  APP_PACKAGE_LIMITS,
  APP_PACKAGE_PERMISSIONS,
  findBuiltinApp,
  isValidAppId,
} from "../../shared/apps.js";
import { isZipData, readZip } from "../../shared/zip.js";

export class AppPackageError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AppPackageError";
    this.code = code;
  }
}

const FILE_MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".txt": "text/plain",
  ".md": "text/plain",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
};

export function appFileMime(name) {
  const clean = String(name ?? "").toLowerCase();
  const dot = clean.lastIndexOf(".");
  if (dot < 0) return null;
  return FILE_MIME[clean.slice(dot)] ?? null;
}

function extensionOf(name) {
  const base = String(name ?? "").split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot <= 0 ? "" : base.slice(dot).toLowerCase();
}

export function safeAppPath(raw) {
  const value = String(raw ?? "")
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .trim();
  if (!value || value.startsWith("/") || value.includes("\0") || value.length > 200)
    return null;
  const segments = value.split("/");
  if (segments.length > 8) return null;
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || segment.length > 80)
      return null;
    if (!/^[A-Za-z0-9_][A-Za-z0-9._ -]*$/.test(segment)) return null;
    if (segment.endsWith(".") || segment.endsWith(" ")) return null;
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(segment)) return null;
  }
  return segments.join("/");
}

function cleanText(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

function manifestFrom(files) {
  const manifestPath = APP_PACKAGE_LIMITS.manifestName;
  const raw = files.get(manifestPath);
  if (!raw)
    throw new AppPackageError(
      "invalid",
      `O pacote precisa ter ${manifestPath} na raiz.`,
    );
  if (raw.length > APP_PACKAGE_LIMITS.maxManifestBytes)
    throw new AppPackageError("invalid", "O manifesto do app é grande demais.");
  let parsed;
  try {
    const text = Buffer.from(raw)
      .toString("utf8")
      .replace(/^\uFEFF/, "");
    parsed = JSON.parse(text);
  } catch {
    throw new AppPackageError("invalid", "O manifesto do app não é um JSON válido.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new AppPackageError("invalid", "Manifesto do app inválido.");
  if (parsed.format !== "vertice-app")
    throw new AppPackageError(
      "invalid",
      `O manifesto precisa ter "format": "vertice-app".`,
    );

  const id = String(parsed.id ?? "").trim().toLowerCase();
  if (!isValidAppId(id))
    throw new AppPackageError(
      "invalid",
      "O id do app deve ter 2 a 32 caracteres: letras minúsculas, números e hífen.",
    );
  if (findBuiltinApp(id))
    throw new AppPackageError(
      "invalid",
      "Esse id pertence a um aplicativo embutido do Vértice.",
    );

  const name = cleanText(parsed.name, 48);
  if (name.length < 2)
    throw new AppPackageError("invalid", "O app precisa de um nome (2 a 48 caracteres).");
  const description = cleanText(parsed.description, 240);

  const version = cleanText(parsed.version, 24);
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]{1,24})?$/.test(version))
    throw new AppPackageError("invalid", "Use uma versão no formato 1.0.0.");

  const entry = safeAppPath(parsed.entry || "index.html");
  if (!entry || extensionOf(entry) !== ".html" || !files.has(entry))
    throw new AppPackageError(
      "invalid",
      "A entrada do app precisa ser um arquivo .html existente no pacote.",
    );

  const rawIcon = cleanText(parsed.icon, 24);
  const icon = Array.from(rawIcon).slice(0, 4).join("") || "🧩";
  const color = /^#[0-9a-fA-F]{6}$/.test(String(parsed.color ?? ""))
    ? String(parsed.color)
    : "#c7f277";

  const minInput = parsed.minPlayers === undefined ? 1 : Number(parsed.minPlayers);
  const maxInput =
    parsed.maxPlayers === undefined
      ? APP_LIMITS.maxParticipants
      : Number(parsed.maxPlayers);
  if (
    !Number.isInteger(minInput) ||
    !Number.isInteger(maxInput) ||
    minInput < 1 ||
    maxInput > APP_LIMITS.maxParticipants ||
    minInput > maxInput
  )
    throw new AppPackageError(
      "invalid",
      `Use de 1 a ${APP_LIMITS.maxParticipants} jogadores (minPlayers <= maxPlayers).`,
    );

  let permissions = [...APP_PACKAGE_PERMISSIONS];
  if (parsed.permissions !== undefined) {
    if (!Array.isArray(parsed.permissions))
      throw new AppPackageError("invalid", "permissions precisa ser uma lista.");
    permissions = [];
    for (const rawPermission of parsed.permissions) {
      const permission = String(rawPermission ?? "");
      if (!APP_PACKAGE_PERMISSIONS.includes(permission))
        throw new AppPackageError(
          "invalid",
          `Permissão desconhecida no app: ${permission}`,
        );
      if (!permissions.includes(permission)) permissions.push(permission);
    }
  }

  return {
    id,
    name,
    description,
    version,
    entry,
    icon,
    color,
    minPlayers: minInput,
    maxPlayers: maxInput,
    permissions,
  };
}

/**
 * Validates and unpacks a community app ZIP. No file is written here; the
 * store only receives the cleaned manifest and file map.
 */
export async function parseAppPackage(input) {
  const bytes =
    input instanceof Uint8Array ? input : new Uint8Array(input ?? []);
  if (!bytes.length)
    throw new AppPackageError("invalid", "Envie um arquivo ZIP do aplicativo.");
  if (bytes.length > APP_PACKAGE_LIMITS.maxPackageBytes)
    throw new AppPackageError("too-large", "O pacote do app é grande demais.");
  if (!isZipData(bytes))
    throw new AppPackageError("invalid", "O pacote do app precisa ser um arquivo ZIP.");

  let entries;
  try {
    entries = await readZip(bytes, {
      maxFiles: APP_PACKAGE_LIMITS.maxFiles,
      maxFileBytes: APP_PACKAGE_LIMITS.maxFileBytes,
      maxTotalBytes: APP_PACKAGE_LIMITS.maxTotalBytes,
    });
  } catch (error) {
    const message = String(error?.message ?? error);
    if (/grande demais/i.test(message))
      throw new AppPackageError("too-large", message);
    throw new AppPackageError("invalid", message);
  }
  if (!entries.size)
    throw new AppPackageError("invalid", "O pacote do app está vazio.");

  const files = new Map();
  let total = 0;
  for (const [rawPath, data] of entries) {
    const path = safeAppPath(rawPath);
    if (!path || path !== rawPath)
      throw new AppPackageError("invalid", `Caminho inválido no pacote: ${rawPath}`);
    if (data.length > APP_PACKAGE_LIMITS.maxFileBytes)
      throw new AppPackageError("too-large", `Arquivo grande demais: ${path}`);
    total += data.length;
    if (total > APP_PACKAGE_LIMITS.maxTotalBytes)
      throw new AppPackageError("too-large", "O pacote do app é grande demais.");
    if (!appFileMime(path))
      throw new AppPackageError(
        "invalid",
        `Tipo de arquivo não permitido no app: ${path}`,
      );
    files.set(path, data);
  }

  const manifest = manifestFrom(files);
  return { manifest, files };
}
