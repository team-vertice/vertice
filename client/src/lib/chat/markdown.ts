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

export const blocoDeCodigoAberto = (texto: string): boolean =>
  (texto.match(/```/g)?.length ?? 0) % 2 === 1;

const ENFASES: { tipo: "negrito" | "italico" | "riscado"; padrao: RegExp }[] = [
  { tipo: "negrito", padrao: /\*\*(?=\S)([\s\S]+?)\*\*/ },
  { tipo: "riscado", padrao: /~~(?=\S)([\s\S]+?)~~/ },
  { tipo: "italico", padrao: /\*(?=[^\s*])([^*]+?)\*/ },
  // Underlined only outside words: nome_de_variavel is not italicized.
  { tipo: "italico", padrao: /(?<![\p{L}\p{N}])_(?=\S)([^_]+?)_(?![\p{L}\p{N}])/u },
];

function enfases(texto: string): Trecho[] {
  let melhor: { inicio: number; fim: number; tipo: Trecho["tipo"]; dentro: string } | null = null;
  for (const { tipo, padrao } of ENFASES) {
    const achado = padrao.exec(texto);
    if (achado && (melhor === null || achado.index < melhor.inicio))
      melhor = { inicio: achado.index, fim: achado.index + achado[0].length, tipo, dentro: achado[1]! };
  }
  if (!melhor) return partesDoTexto(texto);
  return [
    ...(melhor.inicio > 0 ? partesDoTexto(texto.slice(0, melhor.inicio)) : []),
    { tipo: melhor.tipo, filhos: enfases(melhor.dentro) } as Trecho,
    ...(melhor.fim < texto.length ? enfases(texto.slice(melhor.fim)) : []),
  ];
}

/**
 * One-line excerpts: `código` first (nothing inside is interpreted).
 */
function trechos(texto: string): Trecho[] {
  const saida: Trecho[] = [];
  let ultimo = 0;
  for (const achado of texto.matchAll(/`([^`\n]+)`/g)) {
    const inicio = achado.index ?? 0;
    if (inicio > ultimo) saida.push(...enfases(texto.slice(ultimo, inicio)));
    saida.push({ tipo: "codigo", valor: achado[1]! });
    ultimo = inicio + achado[0].length;
  }
  if (ultimo < texto.length) saida.push(...enfases(texto.slice(ultimo)));
  return saida;
}

/**
 * Text outside the code: lines with "> " become quotations, the rest paragraphs.
 */
function prosa(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  type Acumulado = { tipo: "paragrafo" | "citacao"; linhas: string[] };
  let atual = null as Acumulado | null;
  for (const linha of texto.split("\n")) {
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

export function interpretar(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  let ultimo = 0;
  for (const achado of texto.matchAll(CERCA)) {
    const inicio = achado.index ?? 0;
    if (inicio > ultimo) blocos.push(...prosa(texto.slice(ultimo, inicio).replace(/\n$/, "")));
    blocos.push({
      tipo: "codigo",
      linguagem: achado[1]?.toLowerCase() ?? null,
      codigo: achado[2]!.replace(/^\n/, "").replace(/\n$/, ""),
    });
    ultimo = inicio + achado[0].length;
    if (texto[ultimo] === "\n") ultimo += 1;
  }
  if (ultimo < texto.length) blocos.push(...prosa(texto.slice(ultimo)));
  return blocos;
}

/**
 * Text links that are not in code — those that can become embed.
 */
export function linksForaDoCodigo(blocos: Bloco[]): string[] {
  const links: string[] = [];
  const visitar = (lista: Trecho[]) => {
    for (const t of lista) {
      if (t.tipo === "link") links.push(t.url);
      else if ("filhos" in t) visitar(t.filhos);
    }
  };
  for (const bloco of blocos) if (bloco.tipo !== "codigo") visitar(bloco.conteudo);
  return links;
}
