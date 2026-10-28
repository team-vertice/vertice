// Chat Markdown: a subset, interpreted as a tree — never HTML. Who
// draw is the component, with React elements; none of the text becomes marking.
//
// Supported: ```bloco de código``` (com linguagem), `code`, **bold**,
// *italics* / _italics_, ~~crossed out~~, > citation, and links.
import { partesDoTexto } from "./links";

export type Trecho =
  | { tipo: "texto"; valor: string }
  | { tipo: "link"; url: string }
  | { tipo: "codigo"; valor: string }
  | { tipo: "negrito" | "italico" | "riscado"; filhos: Trecho[] };

export type Bloco =
  | { tipo: "codigo"; linguagem: string | null; codigo: string }
  | { tipo: "paragrafo" | "citacao"; conteudo: Trecho[] };

// ```linguagem\n…``` ou ```…``` on the same line. Language is only valid when glued to crases.
const CERCA = /```(?:([\w+#.-]+)\n)?([\s\S]*?)```/g;

export const blocoDeCodigoAberto = (text: string): boolean =>
  (text.match(/```/g)?.length ?? 0) % 2 === 1;

const ENFASES: { tipo: "negrito" | "italico" | "riscado"; padrao: RegExp }[] = [
  { tipo: "negrito", padrao: /\*\*(?=\S)([\s\S]+?)\*\*/ },
  { tipo: "riscado", padrao: /~~(?=\S)([\s\S]+?)~~/ },
  { tipo: "italico", padrao: /\*(?=[^\s*])([^*]+?)\*/ },
  // Underlined only outside words: nome_de_variavel is not italicized.
  { tipo: "italico", padrao: /(?<![\p{L}\p{N}])_(?=\S)([^_]+?)_(?![\p{L}\p{N}])/u },
];

function enfases(text: string): Trecho[] {
  let melhor: { inicio: number; fim: number; tipo: Trecho["tipo"]; dentro: string } | null = null;
  for (const { tipo, padrao } of ENFASES) {
    const achado = padrao.exec(text);
    if (achado && (melhor === null || achado.index < melhor.inicio))
      melhor = { inicio: achado.index, fim: achado.index + achado[0].length, tipo, dentro: achado[1]! };
  }
  if (!melhor) return partesDoTexto(text);
  return [
    ...(melhor.inicio > 0 ? partesDoTexto(text.slice(0, melhor.inicio)) : []),
    { tipo: melhor.tipo, filhos: enfases(melhor.dentro) } as Trecho,
    ...(melhor.fim < text.length ? enfases(text.slice(melhor.fim)) : []),
  ];
}

/**
 * One-line excerpts: `código` first (nothing inside is interpreted).
 */
function trechos(text: string): Trecho[] {
  const output: Trecho[] = [];
  let last = 0;
  for (const achado of text.matchAll(/`([^`\n]+)`/g)) {
    const start = achado.index ?? 0;
    if (start > last) output.push(...enfases(text.slice(last, start)));
    output.push({ tipo: "codigo", valor: achado[1]! });
    last = start + achado[0].length;
  }
  if (last < text.length) output.push(...enfases(text.slice(last)));
  return output;
}

/**
 * Text outside the code: lines with "> " become quotations, the rest paragraphs.
 */
function prosa(text: string): Bloco[] {
  const blocos: Bloco[] = [];
  type Acumulado = { tipo: "paragrafo" | "citacao"; linhas: string[] };
  let atual = null as Acumulado | null;
  for (const linha of text.split("\n")) {
    const citacao = /^>\s?/.test(linha);
    const tipo = citacao ? "citacao" : "paragrafo";
    const conteudo = citacao ? linha.replace(/^>\s?/, "") : linha;
    if (atual?.tipo !== tipo) {
      if (atual) blocos.push({ tipo: atual.tipo, conteudo: trechos(atual.linhas.join("\n")) });
      atual = { tipo, linhas: [] };
    }
    atual.linhas.push(conteudo);
  }
  if (atual) blocos.push({ tipo: atual.tipo, conteudo: trechos(atual.linhas.join("\n")) });
  // Loose blank lines between blocks do not become empty paragraphs.
  return blocos.filter(
    (b) => b.tipo !== "paragrafo" || b.conteudo.some((t) => t.tipo !== "texto" || t.valor.trim()),
  );
}

export function interpretar(text: string): Bloco[] {
  const blocos: Bloco[] = [];
  let last = 0;
  for (const achado of text.matchAll(CERCA)) {
    const start = achado.index ?? 0;
    if (start > last) blocos.push(...prosa(text.slice(last, start).replace(/\n$/, "")));
    blocos.push({
      tipo: "codigo",
      linguagem: achado[1]?.toLowerCase() ?? null,
      codigo: achado[2]!.replace(/^\n/, "").replace(/\n$/, ""),
    });
    last = start + achado[0].length;
    if (text[last] === "\n") last += 1;
  }
  if (last < text.length) blocos.push(...prosa(text.slice(last)));
  return blocos;
}

/**
 * Text links that are not in code — those that can become embed.
 */
export function linksForaDoCodigo(blocos: Bloco[]): string[] {
  const links: string[] = [];
  const visitar = (list: Trecho[]) => {
    for (const t of list) {
      if (t.tipo === "link") links.push(t.url);
      else if ("filhos" in t) visitar(t.filhos);
    }
  };
  for (const bloco of blocos) if (bloco.tipo !== "codigo") visitar(bloco.conteudo);
  return links;
}
