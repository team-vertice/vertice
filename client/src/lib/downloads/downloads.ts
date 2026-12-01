// Logic of the "download the app" warning: without React, to test alone.
// The catalogue is the latest public release of the official release-only
// repository. It never depends on the server the person is using.

const RELEASES_API =
  "https://api.github.com/repos/team-vertice/vertice-releases/releases/latest";

export type DownloadSystem = "windows" | "linux" | "macos" | "android";

export interface DownloadLink {
  id: string;
  system: DownloadSystem;
  label: string;
  /** Published version (used by the Android updater). */
  version?: string;
  /** SHA-512 in base64 (used by the Android updater). */
  sha512?: string;
  /** SHA-256 in hex, as published by GitHub release assets. */
  sha256?: string;
  url: string;
}

export interface ServerDownloads {
  /**
   * The most recent published; null if it was not informed.
   */
  version: string | null;
  links: DownloadLink[];
}

/**
 * The system of those who browse, or null where there is no app to download (phone, tablet).
 */
export function browserSystem(userAgent: string): DownloadSystem | null {
  // Android and iOS contain "Linux" and "Mac OS X": check them first.
  if (/iphone|ipad|ipod/i.test(userAgent)) return null;
  if (/android/i.test(userAgent)) return "android";
  if (/mobile/i.test(userAgent)) return null;
  if (/windows/i.test(userAgent)) return "windows";
  if (/macintosh|mac os x/i.test(userAgent)) return "macos";
  if (/linux|x11|cros/i.test(userAgent)) return "linux";
  return null;
}

/**
 * The option that has already been chosen: the one from the person's system, or the first one that exists.
 */
export function initialChoice(links: DownloadLink[], system: DownloadSystem | null): DownloadLink | null {
  return links.find((link) => link.system === system) ?? links[0] ?? null;
}

/** Latest Android APK newer than the installed version, or null. */
export function latestAndroidUpdate(
  links: DownloadLink[],
  currentVersion: string,
): DownloadLink | null {
  const candidates = links.filter(
    (link) => link.system === "android" && Boolean(link.version),
  );
  const newest = candidates.reduce<DownloadLink | null>(
    (best, link) => {
      if (!link.version) return best;
      if (!best?.version) return link;
      return isNewerVersion(link.version, best.version) ? link : best;
    },
    null,
  );
  return newest?.version && isNewerVersion(newest.version, currentVersion)
    ? newest
    : null;
}

function versionParts(version: string): number[] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/**
 * Is `candidate` newer than `current`? Compares number to number ("1.10.0" > "1.9.9").
 */
export function isNewerVersion(candidate: string, current: string): boolean {
  const a = versionParts(candidate);
  const b = versionParts(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! > b[i]!;
  return false;
}

interface ServerDownloadLink {
  id?: string;
  sistema?: DownloadSystem;
  system?: DownloadSystem;
  rotulo?: string;
  label?: string;
  versao?: string;
  version?: string;
  sha512?: string;
  sha256?: string;
  url?: string;
}

interface ServerDownloadsPayload {
  tag_name?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    digest?: string | null;
  }>;
  versao?: string | null;
  version?: string | null;
  links?: ServerDownloadLink[];
}

const ASSET_KINDS: Array<{
  pattern: RegExp;
  system: DownloadSystem;
  label: string;
  id: string;
  order: number;
}> = [
  { pattern: /\.exe$/i, system: "windows", label: "Windows", id: "windows", order: 0 },
  { pattern: /\.deb$/i, system: "linux", label: "Linux (.deb)", id: "linux-deb", order: 1 },
  { pattern: /\.AppImage$/i, system: "linux", label: "Linux (AppImage)", id: "linux-appimage", order: 2 },
  { pattern: /\.rpm$/i, system: "linux", label: "Linux (.rpm)", id: "linux-rpm", order: 3 },
  { pattern: /\.(dmg|pkg)$/i, system: "macos", label: "macOS", id: "macos", order: 4 },
  { pattern: /\.apk$/i, system: "android", label: "Android (APK)", id: "android", order: 5 },
];

function digest(value: string | null | undefined): { sha512?: string; sha256?: string } {
  const text = String(value ?? "");
  const [kind, hash] = text.split(":", 2);
  if (!hash) return {};
  if (kind === "sha512") return { sha512: hash };
  if (kind === "sha256") return { sha256: hash };
  return {};
}

function fromRelease(payload: ServerDownloadsPayload): ServerDownloads | null {
  const version = String(payload.tag_name ?? "").replace(/^v/, "");
  if (!version) return null;
  const links: Array<DownloadLink & { order: number }> = [];
  for (const asset of payload.assets ?? []) {
    const name = String(asset.name ?? "");
    const url = String(asset.browser_download_url ?? "");
    if (!name || !url) continue;
    const kind = ASSET_KINDS.find((entry) => entry.pattern.test(name));
    if (!kind) continue;
    const arm64 = /arm64|aarch64/i.test(name);
    links.push({
      id: `${kind.id}${arm64 ? "-arm64" : ""}`,
      system: kind.system,
      label: `${kind.label}${arm64 ? " (ARM64)" : ""}`,
      version,
      url,
      ...digest(asset.digest),
      order: kind.order,
    });
  }
  if (!links.length) return null;
  links.sort((a, b) => a.order - b.order);
  return {
    version,
    links: links.map(({ order: _order, ...link }) => link),
  };
}

function fromManifest(payload: ServerDownloadsPayload): ServerDownloads | null {
  const links: DownloadLink[] = [];
  for (const link of payload.links ?? []) {
    const system = link.system ?? link.sistema;
    const url = String(link.url ?? "");
    if (!system || !url) continue;
    links.push({
      id: String(link.id ?? system),
      system,
      label: String(link.label ?? link.rotulo ?? system),
      ...(link.version ?? link.versao
        ? { version: link.version ?? link.versao }
        : {}),
      ...(link.sha512 ? { sha512: link.sha512 } : {}),
      ...(link.sha256 ? { sha256: link.sha256 } : {}),
      url,
    });
  }
  if (!links.length) return null;
  return {
    version: payload.version ?? payload.versao ?? null,
    links,
  };
}

export async function fetchDownloads(signal?: AbortSignal): Promise<ServerDownloads | null> {
  try {
    const response = await fetch(RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" },
      signal: signal ?? null,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as ServerDownloadsPayload;
    // `links` is the shape of a pre-generated manifest; `tag_name`/`assets`
    // is the GitHub Releases API. Keeping both makes the parser testable and
    // leaves room for publishing a static manifest later.
    return Array.isArray(data.links)
      ? fromManifest(data)
      : fromRelease(data);
  } catch {
    return null;
  }
}
