// Links within chat messages: which excerpts are links and which are links
// are from YouTube. Pure: the component is the one who designs it.

export type ParteDoTexto = { tipo: "texto"; valor: string } | { tipo: "link"; url: string };

// Only http and https — `javascript:` and the like never saw a link.
const LINK = /\bhttps?:\/\/[^\s<>"']+/gi;
// Punctuation pasted at the end is almost always from the sentence, not the link.
const PONTUACAO_DO_FIM = /[.,;:!?)\]}'"]+$/;

export function partesDoTexto(text: string): ParteDoTexto[] {
  const partes: ParteDoTexto[] = [];
  let last = 0;
  for (const achado of text.matchAll(LINK)) {
    let url = achado[0];
    const sobra = PONTUACAO_DO_FIM.exec(url)?.[0] ?? "";
    // A ")" only comes out if it doesn't close a "(" in the link itself (Wikipedia does this).
    const fechaDentro = sobra.startsWith(")") && url.slice(0, -sobra.length).includes("(");
    if (sobra && !fechaDentro) url = url.slice(0, -sobra.length);
    const start = achado.index ?? 0;
    if (start > last) partes.push({ tipo: "texto", valor: text.slice(last, start) });
    partes.push({ tipo: "link", url });
    last = start + url.length;
  }
  if (last < text.length) partes.push({ tipo: "texto", valor: text.slice(last) });
  return partes;
}

export const linksDoTexto = (text: string): string[] =>
  partesDoTexto(text).flatMap((parte) => (parte.tipo === "link" ? [parte.url] : []));

const ID_DO_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;
const HOSTS_DO_YOUTUBE = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);

/**
 * The video id, if the link is from YouTube; otherwise null.
 */
export function idDoYoutube(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  let id: string | null = null;
  if (url.hostname === "youtu.be") id = url.pathname.slice(1).split("/")[0] ?? null;
  else if (HOSTS_DO_YOUTUBE.has(url.hostname)) {
    const [, primeira, segunda] = url.pathname.split("/");
    if (primeira === "watch") id = url.searchParams.get("v");
    else if (primeira === "shorts" || primeira === "embed" || primeira === "live") id = segunda ?? null;
  }
  return id && ID_DO_YOUTUBE.test(id) ? id : null;
}
