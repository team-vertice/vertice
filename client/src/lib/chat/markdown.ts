// Chat Markdown: a subset, interpreted as a tree — never HTML. Who
// draws is the component, with React elements; none of the text becomes markup.
//
// Supported: ```code block``` (with language), `code`, **bold**,
// *italics* / _italics_, ~~crossed out~~, > quote, and links.
import { textParts } from "./links";

export type Snippet =
  | { type: "text"; value: string }
  | { type: "link"; url: string }
  | { type: "code"; value: string }
  | { type: "bold" | "italic" | "strikethrough"; children: Snippet[] };

export type MarkdownBlock =
  | { type: "code"; language: string | null; code: string }
  | { type: "paragraph" | "quote"; content: Snippet[] };

// ```language\n…``` or ```…``` on the same line. Language is only valid when glued to backticks.
const FENCE = /```(?:([\w+#.-]+)\n)?([\s\S]*?)```/g;

export const openCodeBlock = (text: string): boolean =>
  (text.match(/```/g)?.length ?? 0) % 2 === 1;

const EMPHASIS = [
  { type: "bold", pattern: /\*\*(?=\S)([\s\S]+?)\*\*/ },
  { type: "strikethrough", pattern: /~~(?=\S)([\s\S]+?)~~/ },
  { type: "italic", pattern: /\*(?=[^\s*])([^*]+?)\*/ },
  // Underlined only outside words: variable_name is not italicized.
  { type: "italic", pattern: /(?<![\p{L}\p{N}])_(?=\S)([^_]+?)_(?![\p{L}\p{N}])/u },
];

function emphasisList(text: string): Snippet[] {
  let best = null;
  for (const { type: kind, pattern } of EMPHASIS) {
    const found = pattern.exec(text);
    if (found && (best === null || found.index < best.start))
      best = { start: found.index, end: found.index + found[0].length, type: kind, inside: found[1]! };
  }
  if (!best) return textParts(text);
  return [
    ...(best.start > 0 ? textParts(text.slice(0, best.start)) : []),
    { type: best.type, children: emphasisList(best.inside) } as Snippet,
    ...(best.end < text.length ? emphasisList(text.slice(best.end)) : []),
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
    output.push({ type: "code", value: found[1]! });
    last = start + found[0].length;
  }
  if (last < text.length) output.push(...emphasisList(text.slice(last)));
  return output;
}

/**
 * Text outside the code: lines with "> " become quotes, the rest paragraphs.
 */
function prose(text: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  type AccumulatedText = { type: "paragraph" | "quote"; lines: string[] };
  let current = null as AccumulatedText | null;
  for (const line of text.split("\n")) {
    const quote = /^>\s?/.test(line);
    const kind = quote ? "quote" : "paragraph";
    const content = quote ? line.replace(/^>\s?/, "") : line;
    if (current?.type !== kind) {
      if (current) blocks.push({ type: current.type, content: snippets(current.lines.join("\n")) });
      current = { type: kind, lines: [] };
    }
    current.lines.push(content);
  }
  if (current) blocks.push({ type: current.type, content: snippets(current.lines.join("\n")) });
  // Loose blank lines between blocks do not become empty paragraphs.
  return blocks.filter(
    (b) => b.type !== "paragraph" || b.content.some((t) => t.type !== "text" || t.value.trim()),
  );
}

export function parse(text: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let last = 0;
  for (const found of text.matchAll(FENCE)) {
    const start = found.index ?? 0;
    if (start > last) blocks.push(...prose(text.slice(last, start).replace(/\n$/, "")));
    blocks.push({
      type: "code",
      language: found[1]?.toLowerCase() ?? null,
      code: found[2]!.replace(/^\n/, "").replace(/\n$/, ""),
    });
    last = start + found[0].length;
    if (text[last] === "\n") last += 1;
  }
  if (last < text.length) blocks.push(...prose(text.slice(last)));
  return blocks;
}

/**
 * Text links that are not in code — those that can become embeds.
 */
export function linksOutsideCode(blocks: MarkdownBlock[]): string[] {
  const links: string[] = [];
  const visit = (list: Snippet[]) => {
    for (const t of list) {
      if (t.type === "link") links.push(t.url);
      else if ("children" in t) visit(t.children);
    }
  };
  for (const block of blocks) if (block.type !== "code") visit(block.content);
  return links;
}
