import {
  parseReleaseInfo,
  releaseInfoItems,
} from "@shared/release-info.js";
import { normalizeLanguage, type Language } from "@/i18n/languages";

export interface WhatsNewRelease {
  version: string;
  items: Record<Language, string[]>;
}

export interface WhatsNewSection {
  title?: string;
  items: string[];
}

export interface WhatsNewEntry {
  version: string;
  name: string;
  date: string;
  url: string;
  sections: WhatsNewSection[];
}

export interface WhatsNewData {
  current: WhatsNewEntry | null;
  previous: WhatsNewEntry[];
}

const RELEASES_URL =
  "https://api.github.com/repos/team-vertice/vertice-releases/releases?per_page=20";

/**
 * Fallback notes bundled with the app. The primary source is the
 * `info-release.yml` asset attached to each public GitHub release; these are
 * used when the asset is missing or the network is unavailable.
 */
export const WHATS_NEW_RELEASES: WhatsNewRelease[] = [
  {
    version: "2.15.2",
    items: {
      pt: [
        "Anexos do chat agora mantêm o nome original e o tipo correto ao baixar, seja áudio, imagem ou arquivo.",
        "Segurança reforçada: todos os uploads passam por limpeza de metadados antes de serem salvos, removendo EXIF/GPS, tags de áudio e dados internos.",
      ],
      en: [
        "Chat attachments now keep their original name and the correct type when downloaded, whether audio, image or file.",
        "Stronger security: every upload is cleaned of metadata before being stored, removing EXIF/GPS, audio tags and internal data.",
      ],
      es: [
        "Los adjuntos del chat ahora conservan el nombre original y el tipo correcto al descargarse, ya sean audio, imagen o archivo.",
        "Seguridad reforzada: todas las subidas se limpian de metadatos antes de guardarse, eliminando EXIF/GPS, etiquetas de audio y datos internos.",
      ],
    },
  },
  {
    version: "2.15.1",
    items: {
      pt: [
        "O botão de novidades agora também aparece na versão web, ao lado das notificações, para você reabrir o que mudou quando quiser.",
        "A edição da tela inicial fica concentrada na própria tela inicial, deixando o painel administrativo mais limpo e sem um editor duplicado.",
      ],
      en: [
        "The What's new button now also appears in the web version, next to notifications, so you can reopen the release notes whenever you want.",
        "Home screen editing stays right on the home screen itself, keeping the admin panel cleaner with no duplicate editor.",
      ],
      es: [
        "El botón de novedades ahora también aparece en la versión web, junto a las notificaciones, para volver a abrir las notas cuando quieras.",
        "La edición de la pantalla inicial sigue directamente en la propia pantalla inicial, con un panel administrativo más limpio y sin un editor duplicado.",
      ],
    },
  },
  {
    version: "2.15.0",
    items: {
      pt: [
        "Tela inicial sob medida: o Dono e administradores agora adicionam textos, imagens, GIFs, vídeos e tópicos direto na tela inicial.",
        "Tópicos na ordem que você quiser: adicione no topo, entre tópicos ou no fim, e mova com as setas.",
        "Vários servidores VPN: adicione endereços .nuuvia.vpn na lista de servidores, com senha opcional, e conecte com um clique.",
        "Mais formatos de imagem e vídeo: PNG, JPG, WebP, AVIF, GIF, BMP, MP4, WebM, MOV, MKV e AVI.",
        "O ícone de jornal no topo reabre estas novidades quando você quiser.",
      ],
      en: [
        "Home screen your way: the Owner and administrators can now add text, images, GIFs, videos and topics directly on the home screen.",
        "Topics in any order: add at the top, between topics or at the bottom, and move them with the arrows.",
        "Multiple VPN servers: add .nuuvia.vpn addresses to the server list, with an optional password, and connect in one click.",
        "More image and video formats: PNG, JPG, WebP, AVIF, GIF, BMP, MP4, WebM, MOV, MKV and AVI.",
        "The newspaper icon in the top bar reopens these notes whenever you want.",
      ],
      es: [
        "Pantalla inicial a tu manera: el Dueño y los administradores ahora añaden textos, imágenes, GIFs, vídeos y temas directamente en la pantalla inicial.",
        "Temas en el orden que quieras: añade al principio, entre temas o al final, y muévelos con las flechas.",
        "Varios servidores VPN: añade direcciones .nuuvia.vpn a la lista de servidores, con contraseña opcional, y conéctate con un clic.",
        "Más formatos de imagen y vídeo: PNG, JPG, WebP, AVIF, GIF, BMP, MP4, WebM, MOV, MKV y AVI.",
        "El icono de periódico en la barra superior vuelve a abrir estas novedades cuando quieras.",
      ],
    },
  },
];

function versionParts(value: string): number[] {
  return String(value ?? "")
    .split(/[.-]/)
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0);
}

/**
 * The "What's new" modal opens automatically only when the major or minor
 * component changes (x or y of x.y.z). Patch releases stay available through
 * the newspaper button but do not interrupt the user.
 */
export function shouldAutoShowWhatsNew(
  installedVersion: string,
  seenVersion: string | null | undefined,
): boolean {
  if (!seenVersion) return true;
  if (compareVersions(installedVersion, seenVersion) <= 0) return false;
  const current = versionParts(installedVersion);
  const seen = versionParts(seenVersion);
  return current[0] !== seen[0] || current[1] !== seen[1];
}

export function compareVersions(a: string, b: string): number {
  const left = versionParts(a);
  const right = versionParts(b);
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * Newest bundled release that is not ahead of the installed version.
 */
export function releaseForVersion(version: string): WhatsNewRelease | null {
  let chosen: WhatsNewRelease | null = null;
  for (const release of WHATS_NEW_RELEASES) {
    if (compareVersions(release.version, version) > 0) continue;
    if (!chosen || compareVersions(release.version, chosen.version) > 0)
      chosen = release;
  }
  return chosen;
}

export function releaseItems(
  release: WhatsNewRelease,
  language: string | null | undefined,
): string[] {
  const code = normalizeLanguage(language) ?? "pt";
  return release.items[code] ?? release.items.pt;
}

function entryFromRelease(
  release: WhatsNewRelease,
  language: string | null | undefined,
): WhatsNewEntry {
  return {
    version: release.version,
    name: "",
    date: "",
    url: "",
    sections: [{ items: releaseItems(release, language) }],
  };
}

/** Bundled offline data: current release plus any older bundled releases. */
export function fallbackWhatsNew(
  installedVersion: string,
  language: string | null | undefined,
): WhatsNewData {
  const releases = [...WHATS_NEW_RELEASES].sort((a, b) =>
    compareVersions(b.version, a.version),
  );
  const eligible = releases.filter(
    (release) => compareVersions(release.version, installedVersion) <= 0,
  );
  const [current, ...previous] = eligible;
  if (!current) return { current: null, previous: [] };
  return {
    current: entryFromRelease(current, language),
    previous: previous.slice(0, 10).map((release) =>
      entryFromRelease(release, language),
    ),
  };
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string | null;
  published_at?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export function parseGitHubRelease(raw: GitHubRelease): WhatsNewEntry | null {
  const version = String(raw.tag_name ?? "")
    .trim()
    .replace(/^v/i, "");
  if (!version) return null;
  return {
    version,
    name: String(raw.name ?? "").trim(),
    date: String(raw.published_at ?? ""),
    url: String(raw.html_url ?? ""),
    sections: [],
  };
}

function infoAssetUrl(raw: GitHubRelease): string {
  const asset = (raw.assets ?? []).find((item) =>
    /^info-release\.ya?ml$/i.test(String(item?.name ?? "")),
  );
  return String(asset?.browser_download_url ?? "");
}

async function bundledEntry(
  version: string,
  language: string | null | undefined,
): Promise<WhatsNewEntry | null> {
  const bundled = WHATS_NEW_RELEASES.find(
    (release) => compareVersions(release.version, version) === 0,
  );
  return bundled ? entryFromRelease(bundled, language) : null;
}

async function enrichRelease(
  raw: GitHubRelease,
  base: WhatsNewEntry,
  language: string | null | undefined,
  signal?: AbortSignal,
): Promise<WhatsNewEntry> {
  const infoUrl = infoAssetUrl(raw);
  if (infoUrl) {
    try {
      const response = await fetch(infoUrl, {
        headers: { Accept: "text/yaml, text/plain" },
        signal: signal ?? null,
        cache: "no-store",
      });
      if (response.ok) {
        const info = parseReleaseInfo(await response.text());
        if (
          !info.version ||
          compareVersions(info.version, base.version) === 0
        ) {
          const items = releaseInfoItems(info, language);
          if (items.length) return { ...base, sections: [{ items }] };
        }
      }
    } catch {
      /* fall back to the bundled text below */
    }
  }
  return (await bundledEntry(base.version, language)) ?? base;
}

/**
 * Fetches the public release list, reads each release's `info-release.yml`
 * asset (human-friendly text) and falls back to bundled notes when needed.
 * The GitHub release body itself is never shown in the modal.
 */
export async function fetchWhatsNew(
  installedVersion: string,
  language: string | null | undefined,
  signal?: AbortSignal,
): Promise<WhatsNewData> {
  const fallback = fallbackWhatsNew(installedVersion, language);
  try {
    const response = await fetch(RELEASES_URL, {
      headers: { Accept: "application/vnd.github+json" },
      signal: signal ?? null,
      cache: "no-store",
    });
    if (!response.ok) return fallback;
    const raw = (await response.json()) as unknown;
    if (!Array.isArray(raw)) return fallback;
    const releases = raw
      .filter(
        (item): item is GitHubRelease =>
          Boolean(item) &&
          typeof item === "object" &&
          !(item as GitHubRelease).draft &&
          !(item as GitHubRelease).prerelease,
      )
      .map((item) => ({ raw: item, base: parseGitHubRelease(item) }))
      .filter(
        (entry): entry is { raw: GitHubRelease; base: WhatsNewEntry } =>
          Boolean(entry.base),
      )
      .sort((a, b) => compareVersions(b.base.version, a.base.version));
    if (!releases.length) return fallback;

    const load = (
      list: Array<{ raw: GitHubRelease; base: WhatsNewEntry }>,
    ) =>
      Promise.all(
        list.map((item) =>
          enrichRelease(item.raw, item.base, language, signal),
        ),
      );

    const exactIndex = releases.findIndex(
      (item) => compareVersions(item.base.version, installedVersion) === 0,
    );
    if (exactIndex >= 0) {
      const currentItem = releases[exactIndex]!;
      const previousItems = releases
        .filter(
          (item) =>
            compareVersions(item.base.version, currentItem.base.version) < 0,
        )
        .slice(0, 10);
      const [current, ...previous] = await Promise.all([
        enrichRelease(currentItem.raw, currentItem.base, language, signal),
        ...(await load(previousItems)),
      ]);
      return { current, previous };
    }

    // An unpublished build can still show its bundled notes while the repo
    // supplies the previous releases.
    if (
      fallback.current &&
      compareVersions(fallback.current.version, installedVersion) === 0
    ) {
      const previousItems = releases
        .filter(
          (item) => compareVersions(item.base.version, installedVersion) < 0,
        )
        .slice(0, 10);
      return {
        current: fallback.current,
        previous: await load(previousItems),
      };
    }

    const olderIndex = releases.findIndex(
      (item) => compareVersions(item.base.version, installedVersion) < 0,
    );
    if (olderIndex < 0) return fallback;
    const currentItem = releases[olderIndex]!;
    const previousItems = releases
      .filter(
        (item) =>
          compareVersions(item.base.version, currentItem.base.version) < 0,
      )
      .slice(0, 10);
    const [current, ...previous] = await Promise.all([
      enrichRelease(currentItem.raw, currentItem.base, language, signal),
      ...(await load(previousItems)),
    ]);
    return { current, previous };
  } catch {
    return fallback;
  }
}
