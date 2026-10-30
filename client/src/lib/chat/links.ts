// Links within chat messages: which excerpts are links and which are links
// are from YouTube. Pure: the component is the one who designs it.

export type TextPart = { tipo: "texto"; valor: string } | { tipo: "link"; url: string };

// Only http and https — `javascript:` and the like never saw a link.
const LINK = /\bhttps?:\/\/[^\s<>"']+/gi;
// Punctuation pasted at the end is almost always from the sentence, not the link.
const TRAILING_PUNCTUATION = /[.,;:!?)\]}'"]+$/;

export function textParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const found of text.matchAll(LINK)) {
    let url = found[0];
    const remainder = TRAILING_PUNCTUATION.exec(url)?.[0] ?? "";
    // A ")" only comes out if it doesn't close a "(" in the link itself (Wikipedia does this).
    const closesInside = remainder.startsWith(")") && url.slice(0, -remainder.length).includes("(");
    if (remainder && !closesInside) url = url.slice(0, -remainder.length);
    const start = found.index ?? 0;
    if (start > last) parts.push({ tipo: "texto", valor: text.slice(last, start) });
    parts.push({ tipo: "link", url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ tipo: "texto", valor: text.slice(last) });
  return parts;
}

export const textLinks = (text: string): string[] =>
  textParts(text).flatMap((part) => (part.tipo === "link" ? [part.url] : []));

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);

/**
 * The video id, if the link is from YouTube; otherwise null.
 */
export function youtubeId(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  let id: string | null = null;
  if (url.hostname === "youtu.be") id = url.pathname.slice(1).split("/")[0] ?? null;
  else if (YOUTUBE_HOSTS.has(url.hostname)) {
    const [, first, second] = url.pathname.split("/");
    if (first === "watch") id = url.searchParams.get("v");
    else if (first === "shorts" || first === "embed" || first === "live") id = second ?? null;
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}
