// Legacy self-hosted update feed.
//
// Current desktop clients (2.10.0+) verify the fixed official GitHub Releases
// feed and never trust this endpoint. It remains for older clients and for the
// website download catalogue, which is fed by the admin panel.
import { compareVersions } from "./admin/installers.js";

const PLATFORM_FILES = {
  linux: [/\.AppImage$/i, /\.deb$/i, /\.rpm$/i],
  windows: [/\.exe$/i, /\.msi$/i],
  macos: [/\.dmg$/i, /\.pkg$/i, /\.zip$/i],
};

function preferred(entries, system) {
  for (const pattern of PLATFORM_FILES[system] ?? [])
    for (const entry of entries) if (pattern.test(entry.nome)) return entry;
  return entries[0] ?? null;
}

/** Latest version of one platform, with every artifact of that version. */
export function latestInstallerEntries(entries, system) {
  const found = entries.filter((entry) => entry.sistema === system);
  if (!found.length) return [];
  const version = found
    .map((entry) => entry.versao)
    .sort(compareVersions)
    .at(-1);
  return found
    .filter((entry) => entry.versao === version)
    .filter((entry) =>
      (PLATFORM_FILES[system] ?? []).some((pattern) => pattern.test(entry.nome)),
    )
    .sort((a, b) => {
      const left = PLATFORM_FILES[system].findIndex((pattern) => pattern.test(a.nome));
      const right = PLATFORM_FILES[system].findIndex((pattern) => pattern.test(b.nome));
      return left - right;
    })
    .map((entry) => {
      // The admin panel stores the .blockmap as its own entry ("Windows
      // (blockmap)"). Attach it to the installer with the same file name so
      // electron-updater can try a differential download; the download route
      // already resolves `<installer>.blockmap` by name. Without this, the
      // upload is harmless but the updater always downloads the full file.
      const blockmap = found.find(
        (candidate) =>
          candidate.versao === entry.versao &&
          candidate.nome === `${entry.nome}.blockmap`,
      );
      return blockmap ? { ...entry, blockmap } : entry;
    });
}

/**
 * The YAML electron-updater reads. Artifacts live in the admin catalogue and
 * are downloaded through `/baixar/<id>/<name>`; the feed only points at them.
 */
export function updateMetadataYaml(entries, system) {
  if (!entries.length) return null;
  const main = preferred(entries, system);
  if (!main?.sha512) return null;
  const quote = (value) => JSON.stringify(String(value));
  const files = entries.map((entry) => {
    const url = `/baixar/${entry.id}/${encodeURIComponent(entry.nome)}`;
    return [
      `  - url: ${quote(url)}`,
      `    sha512: ${quote(entry.sha512)}`,
      `    size: ${Number(entry.tamanho)}`,
      // electron-updater appends ".blockmap" to the file URL and uses this
      // size to decide whether a differential download is possible. Without
      // it, the uploaded blockmap is never requested.
      ...(entry.blockmap
        ? [`    blockMapSize: ${Number(entry.blockmap.tamanho)}`]
        : []),
    ];
  });
  const date = Number.isFinite(Number(main.enviadoEm))
    ? new Date(Number(main.enviadoEm)).toISOString()
    : new Date().toISOString();
  const mainUrl = `/baixar/${main.id}/${encodeURIComponent(main.nome)}`;
  return [
    `version: ${quote(main.versao)}`,
    "files:",
    ...files.flat(),
    `path: ${quote(mainUrl)}`,
    `sha512: ${quote(main.sha512)}`,
    `releaseDate: ${quote(date)}`,
    "",
  ].join("\n");
}

/**
 * Serves latest.yml/latest-linux.yml from the installers the admin panel
 * already hosts. Returns false when the catalogue has nothing for the
 * platform.
 */
export async function serveCatalogUpdate({
  installers,
  system,
  request,
  response,
}) {
  if (!installers) return false;
  let entries;
  try {
    entries = latestInstallerEntries(await installers.list(), system);
  } catch {
    return false;
  }
  if (!entries.length) return false;

  const hashed = [];
  for (const entry of entries) {
    try {
      hashed.push(await installers.ensureSha512(entry));
    } catch (error) {
      console.warn(
        `[update] could not read ${entry.nome} from the installer storage: ${error.message}`,
      );
    }
  }
  const body = updateMetadataYaml(hashed, system);
  if (!body) return false;

  response.writeHead(200, {
    "Content-Type": "text/yaml; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    "X-Content-Type-Options": "nosniff",
  });
  response.end(request.method === "HEAD" ? undefined : body);
  return true;
}

/** Byte range used by the admin download route, including differential updates. */
export function parseByteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? "").trim());
  if (!match) return null;
  let start = match[1] ? Number(match[1]) : null;
  let end = match[2] ? Number(match[2]) : null;
  if (start === null && end === null) return null;
  if (start === null) {
    start = Math.max(0, size - end);
    end = size - 1;
  } else {
    start = Math.max(0, start);
    end = end === null ? size - 1 : Math.min(end, size - 1);
  }
  if (start > end || start >= size) return null;
  return { start, end };
}
