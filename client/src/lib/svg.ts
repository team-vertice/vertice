/**
 * SVG vindo de um bot é código: antes de desenhar, ele passa por uma allowlist
 * de tags e atributos. O parser do navegador (`DOMParser`) monta a árvore, a
 * gente joga fora tudo o que não está na lista e serializa de novo — o que sai
 * daqui é o único SVG que chega ao DOM.
 *
 * A defesa do servidor (`limparBotoes`) é a primeira camada; esta é a que vale,
 * porque é aqui que o markup vira DOM.
 */
const TAGS_PERMITIDAS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "rect",
  "line",
  "polyline",
  "polygon",
  "ellipse",
  "defs",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "title",
  "desc",
]);

const ATRIBUTOS_PERMITIDOS = new Set([
  "d",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "fill-rule",
  "clip-rule",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "viewbox",
  "width",
  "height",
  "xmlns",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "x2",
  "y1",
  "y2",
  "points",
  "transform",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientunits",
  "id",
]);

/** `href` só vale para o próprio documento (`#id`), nunca para fora. */
const hrefLocal = (valor: string): boolean => valor.trim().startsWith("#");

/**
 * Devolve o SVG seguro, ou `""` quando não sobra nada desenhável.
 *
 * @param markup String com o `<svg …>` anunciado pelo bot.
 * @returns Markup com apenas tags/atributos da allowlist.
 */
export function svgSeguro(markup: unknown): string {
  const bruto = String(markup ?? "").trim();
  if (!bruto.startsWith("<svg") || bruto.length > 2048) return "";
  // Fora do navegador (SSR, teste sem DOM) não há parser: nada é desenhado.
  if (typeof DOMParser === "undefined") return "";

  let documento: Document;
  try {
    documento = new DOMParser().parseFromString(bruto, "image/svg+xml");
  } catch {
    return "";
  }
  const raiz = documento.documentElement;
  if (!raiz || raiz.nodeName.toLowerCase() !== "svg") return "";
  if (documento.querySelector("parsererror")) return "";

  limparArvore(raiz);
  const saida = serializar(raiz);
  return saida.startsWith("<svg") && raiz.children.length ? saida : "";
}

const escapar = (valor: string): string =>
  valor.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Serializa só o que passou na allowlist (sem depender de `outerHTML`). */
function serializar(no: Element): string {
  const nome = no.nodeName.toLowerCase();
  const atributos = [...no.attributes]
    .filter((atributo) => !suspeito(atributo))
    .map((atributo) => ` ${atributo.name}="${escapar(atributo.value)}"`)
    .join("");
  const filhos = [...no.children]
    .filter((filho) => TAGS_PERMITIDAS.has(filho.nodeName.toLowerCase()))
    .map(serializar)
    .join("");
  return `<${nome}${atributos}>${filhos}</${nome}>`;
}

/** Atributo que não pode ir para o DOM (evento, fora da lista, href externo). */
function suspeito(atributo: Attr): boolean {
  const nome = atributo.name.toLowerCase();
  if (nome.startsWith("on")) return true;
  if (nome === "href" || nome === "xlink:href") return !hrefLocal(atributo.value);
  return !ATRIBUTOS_PERMITIDOS.has(nome);
}

/** Tira tags fora da lista (com o conteúdo) e atributos suspeitos. */
function limparArvore(no: Element): void {
  for (const filho of [...no.children]) {
    if (!TAGS_PERMITIDAS.has(filho.nodeName.toLowerCase())) {
      filho.remove();
      continue;
    }
    limparArvore(filho);
  }
  for (const atributo of [...no.attributes])
    if (suspeito(atributo)) no.removeAttribute(atributo.name);
}
