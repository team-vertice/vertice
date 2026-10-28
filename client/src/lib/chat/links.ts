// Links within chat messages: which excerpts are links and which are links
// are from YouTube. Pure: the component is the one who designs it.

export type ParteDoTexto = { tipo: "texto"; valor: string } | { tipo: "link"; url: string };

// Only http and https — `javascript:` and the like never saw a link.
const LINK = /\bhttps?:\/\/[^\s<>"']+/gi;
// Punctuation pasted at the end is almost always from the sentence, not the link.
const PONTUACAO_DO_FIM = /[.,;:!?)\]}'"]+$/;

export function partesDoTexto(texto: string): ParteDoTexto[] {
  const partes: ParteDoTexto[] = [];
  let ultimo = 0;
  for (const achado of texto.matchAll(LINK)) {
    let url = achado[0];
    const sobra = PONTUACAO_DO_FIM.exec(url)?.[0] ?? "";
    // A ")" only comes out if it doesn't close a "(" in the link itself (Wikipedia does this).
    const fechaDentro = sobra.startsWith(")") && url.slice(0, -sobra.length).includes("(");
    if (sobra && !fechaDentro) url = url.slice(0, -sobra.length);
    const inicio = achado.index ?? 0;
    if (inicio > ultimo) partes.push({ tipo: "texto", valor: texto.slice(ultimo, inicio) });
    partes.push({ tipo: "link", url });
    ultimo = inicio + url.length;
  }
  if (ultimo < texto.length) partes.push({ tipo: "texto", valor: texto.slice(ultimo) });
  return partes;
}

export const linksDoTexto = (texto: string): string[] =>
  partesDoTexto(texto).flatMap((parte) => (parte.tipo === "link" ? [parte.url] : []));

const ID_DO_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;
const HOSTS_DO_YOUTUBE = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);

/**
 * The video id, if the link is from YouTube; otherwise null.
 */
export function idDoYoutube(endereco: string): string | null {
  let url: URL;
  try {
    url = new URL(endereco);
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
