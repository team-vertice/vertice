// Logic of the "download the app" warning: without React, to test alone. The links
// come from the server (/api/downloads), configured in compose.

export type SistemaDeDownload = "windows" | "linux" | "macos" | "android";

export interface LinkDeDownload {
  id: string;
  sistema: SistemaDeDownload;
  rotulo: string;
  /** Published version (used by the Android updater). */
  versao?: string;
  /** SHA-512 in base64 (used by the Android updater). */
  sha512?: string;
  url: string;
}

export interface DownloadsDoServidor {
  /**
 * The most recent published; null if it was not informed.
 */
  versao: string | null;
  links: LinkDeDownload[];
}

/**
 * The system of those who browse, or null where there is no app to download (cell phone, tablet).
 */
export function sistemaDoNavegador(userAgent: string): SistemaDeDownload | null {
  // Android and iOS contain "Linux" and "Mac OS X": delete first.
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
export function escolhaInicial(links: LinkDeDownload[], sistema: SistemaDeDownload | null): LinkDeDownload | null {
  return links.find((link) => link.sistema === sistema) ?? links[0] ?? null;
}

/** Latest Android APK newer than the installed version, or null. */
export function atualizacaoAndroidMaisNova(
  links: LinkDeDownload[],
  versaoAtual: string,
): LinkDeDownload | null {
  const candidatos = links.filter(
    (link) => link.sistema === "android" && Boolean(link.versao),
  );
  const maisNova = candidatos.reduce<LinkDeDownload | null>(
    (melhor, link) => {
      if (!link.versao) return melhor;
      if (!melhor?.versao) return link;
      return versaoMaisNova(link.versao, melhor.versao) ? link : melhor;
    },
    null,
  );
  return maisNova?.versao && versaoMaisNova(maisNova.versao, versaoAtual)
    ? maisNova
    : null;
}

function partes(versao: string): number[] | null {
  const achado = /^(\d+)\.(\d+)\.(\d+)/.exec(versao);
  return achado ? [Number(achado[1]), Number(achado[2]), Number(achado[3])] : null;
}

/**
 * Is `candidata` younger than `atual`? Compares number to number ("1.10.0" > "1.9.9").
 */
export function versaoMaisNova(candidata: string, atual: string): boolean {
  const a = partes(candidata);
  const b = partes(atual);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! > b[i]!;
  return false;
}

export async function buscarDownloads(server: string, sinal?: AbortSignal): Promise<DownloadsDoServidor | null> {
  try {
    const resposta = await fetch(new URL("/api/downloads", server), { signal: sinal ?? null });
    if (!resposta.ok) return null;
    const data = (await resposta.json()) as Partial<DownloadsDoServidor>;
    return { versao: data.versao ?? null, links: Array.isArray(data.links) ? data.links : [] };
  } catch {
    return null;
  }
}
