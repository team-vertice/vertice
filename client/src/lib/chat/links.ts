// Links dentro das mensagens do chat: quais trechos são link e quais links
// são do YouTube. Puro: quem desenha é o componente.

export type ParteDoTexto = { tipo: "texto"; valor: string } | { tipo: "link"; url: string };

// Só http e https — `javascript:` e afins nunca viram link.
const LINK = /\bhttps?:\/\/[^\s<>"']+/gi;
// Pontuação colada no fim quase sempre é da frase, não do link.
const PONTUACAO_DO_FIM = /[.,;:!?)\]}'"]+$/;

export function partesDoTexto(texto: string): ParteDoTexto[] {
  const partes: ParteDoTexto[] = [];
  let ultimo = 0;
  for (const achado of texto.matchAll(LINK)) {
    let url = achado[0];
    const sobra = PONTUACAO_DO_FIM.exec(url)?.[0] ?? "";
    // Um ")" só sai se não fecha um "(" do próprio link (Wikipédia faz isso).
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

/** O id do vídeo, se o link é do YouTube; senão null. */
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
