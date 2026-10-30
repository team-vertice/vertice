// Chat Markdown: a subset, interpreted as a tree — never HTML. Who
// draw is the component, with React elements; none of the text becomes marking.
//
// Supported: ```code block``` (with language), `code`, **bold**,
// *italics* / _italics_, ~~crossed out~~, > quote, and links.
import { textParts } from "./links";

export type Snippet =
  | { tipo: "texto"; valor: string }
  | { tipo: "link"; url: string }
  | { tipo: "codigo"; valor: string }
  | { tipo: "negrito" | "italico" | "riscado"; filhos: Snippet[] };

export type MarkdownBlock =
  | { tipo: "codigo"; linguagem: string | null; codigo: string }
  | { tipo: "paragrafo" | "citacao"; conteudo: Snippet[] };

// ```linguagem\n…``` ou ```…``` on the same line. Language is only valid when glued to crases.
const FENCE = /```(?:([\w+#.-]+)\n)?([\s\S]*?)```/g;

export const openCodeBlock = (text: string): boolean =>
  (text.match(/```/g)?.length ?? 0) % 2 === 1;

const EMPHASIS = [
  { tipo: "negrito", padrao: /\*\*(?=\S)([\s\S]+?)\*\*/ },
  { tipo: "riscado", padrao: /~~(?=\S)([\s\S]+?)~~/ },
  { tipo: "italico", padrao: /\*(?=[^\s*])([^*]+?)\*/ },
  // Underlined only outside words: nome_de_variavel is not italicized.
  { tipo: "italico", padrao: /(?<![\p{L}\p{N}])_(?=\S)([^_]+?)_(?![\p{L}\p{N}])/u },
];

function emphasisList(text: string): Snippet[] {
  let best = null;
  for (const { tipo: kind, padrao: pattern } of EMPHASIS) {
    const found = pattern.exec(text);
    if (found && (best === null || found.index < best.inicio))
      best = { inicio: found.index, fim: found.index + found[0].length, tipo: kind, dentro: found[1]! };
  }
  if (!best) return textParts(text);
  return [
    ...(best.inicio > 0 ? textParts(text.slice(0, best.inicio)) : []),
    { tipo: best.tipo, filhos: emphasisList(best.dentro) } as Snippet,
    ...(best.fim < text.length ? emphasisList(text.slice(best.fim)) : []),
  ];
}

/**
 * One-line excerpts: `code` first (nothing inside is interpreted).
 */
function snippets(text: string): Snippet[] {
  const output: Snippet[] = [];
  let last = 0;
  for (const found of text.matchAll(/`([^`\n]+)`/g)) {
    const start = found.index ?? 0;
    if (start > last) output.push(...emphasisList(text.slice(last, start)));
    output.push({ tipo: "codigo", valor: found[1]! });
    last = start + found[0].length;
  }
  if (last < text.length) output.push(...emphasisList(text.slice(last)));
  return output;
}

/**
 * Text outside the code: lines with "> " become quotations, the rest paragraphs.
 */
function prose(text: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  type AccumulatedText = { tipo: "paragrafo" | "citacao"; linhas: string[] };
  let current = null as AccumulatedText | null;
  for (const line of text.split("\n")) {
    const quote = /^>\s?/.test(line);
    const kind = quote ? "citacao" : "paragrafo";
    const content = quote ? line.replace(/^>\s?/, "") : line;
    if (current?.tipo !== kind) {
      if (current) blocks.push({ tipo: current.tipo, conteudo: snippets(current.linhas.join("\n")) });
      current = { tipo: kind, linhas: [] };
    }
    current.linhas.push(content);
  }
  if (current) blocks.push({ tipo: current.tipo, conteudo: snippets(current.linhas.join("\n")) });
  // Loose blank lines between blocks do not become empty paragraphs.
  return blocks.filter(
    (b) => b.tipo !== "paragrafo" || b.conteudo.some((t) => t.tipo !== "texto" || t.valor.trim()),
  );
}

export function parse(text: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let last = 0;
  for (const found of text.matchAll(FENCE)) {
    const start = found.index ?? 0;
    if (start > last) blocks.push(...prose(text.slice(last, start).replace(/\n$/, "")));
    blocks.push({
      tipo: "codigo",
      linguagem: found[1]?.toLowerCase() ?? null,
      codigo: found[2]!.replace(/^\n/, "").replace(/\n$/, ""),
    });
    last = start + found[0].length;
    if (text[last] === "\n") last += 1;
  }
  if (last < text.length) blocks.push(...prose(text.slice(last)));
  return blocks;
}

/**
 * Text links that are not in code — those that can become embed.
 */
export function linksOutsideCode(blocks: MarkdownBlock[]): string[] {
  const links: string[] = [];
  const visit = (list: Snippet[]) => {
    for (const t of list) {
      if (t.tipo === "link") links.push(t.url);
      else if ("filhos" in t) visit(t.filhos);
    }
  };
  for (const block of blocks) if (block.tipo !== "codigo") visit(block.conteudo);
  return links;
}
