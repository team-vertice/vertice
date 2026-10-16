// Lógica do aviso "baixe o app": sem React, para testar sozinha. Os links
// vêm do servidor (/api/downloads), configurados no compose.

export type SistemaDeDownload = "windows" | "linux" | "macos";

export interface LinkDeDownload {
  id: string;
  sistema: SistemaDeDownload;
  rotulo: string;
  url: string;
}

export interface DownloadsDoServidor {
  /** A mais recente publicada; null se não foi informada. */
  versao: string | null;
  links: LinkDeDownload[];
}

/** O sistema de quem navega, ou null onde não há app para baixar (celular, tablet). */
export function sistemaDoNavegador(userAgent: string): SistemaDeDownload | null {
  // Android e iOS contêm "Linux" e "Mac OS X": excluir antes.
  if (/android|iphone|ipad|ipod|mobile/i.test(userAgent)) return null;
  if (/windows/i.test(userAgent)) return "windows";
  if (/macintosh|mac os x/i.test(userAgent)) return "macos";
  if (/linux|x11|cros/i.test(userAgent)) return "linux";
  return null;
}

/** A opção que já vem escolhida: a do sistema da pessoa, ou a primeira que existir. */
export function escolhaInicial(links: LinkDeDownload[], sistema: SistemaDeDownload | null): LinkDeDownload | null {
  return links.find((link) => link.sistema === sistema) ?? links[0] ?? null;
}

function partes(versao: string): number[] | null {
  const achado = /^(\d+)\.(\d+)\.(\d+)/.exec(versao);
  return achado ? [Number(achado[1]), Number(achado[2]), Number(achado[3])] : null;
}

/** `candidata` é mais nova que `atual`? Compara número a número ("1.10.0" > "1.9.9"). */
export function versaoMaisNova(candidata: string, atual: string): boolean {
  const a = partes(candidata);
  const b = partes(atual);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! > b[i]!;
  return false;
}

export async function buscarDownloads(servidor: string, sinal?: AbortSignal): Promise<DownloadsDoServidor | null> {
  try {
    const resposta = await fetch(new URL("/api/downloads", servidor), { signal: sinal ?? null });
    if (!resposta.ok) return null;
    const dados = (await resposta.json()) as Partial<DownloadsDoServidor>;
    return { versao: dados.versao ?? null, links: Array.isArray(dados.links) ? dados.links : [] };
  } catch {
    return null;
  }
}
