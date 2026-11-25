// Logic of the "download the app" warning: without React, to test alone. The links
// come from the server (/api/downloads), configured in compose.

export type DownloadSystem = "windows" | "linux" | "macos" | "android";

export interface DownloadLink {
  id: string;
  system: DownloadSystem;
  label: string;
  /** Published version (used by the Android updater). */
  version?: string;
  /** SHA-512 in base64 (used by the Android updater). */
  sha512?: string;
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
  rotulo?: string;
  versao?: string;
  sha512?: string;
  url?: string;
}

interface ServerDownloadsPayload {
  versao?: string | null;
  links?: ServerDownloadLink[];
}

export async function fetchDownloads(server: string, signal?: AbortSignal): Promise<ServerDownloads | null> {
  try {
    const response = await fetch(new URL("/api/downloads", server), { signal: signal ?? null });
    if (!response.ok) return null;
    const data = (await response.json()) as ServerDownloadsPayload;
    return {
      version: data.versao ?? null,
      links: Array.isArray(data.links)
        ? data.links.map((link) => ({
            id: link.id ?? "",
            system: link.sistema ?? "linux",
            label: link.rotulo ?? "",
            version: link.versao,
            sha512: link.sha512,
            url: link.url ?? "",
          }))
        : [],
    };
  } catch {
    return null;
  }
}
