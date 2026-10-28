/**
 * SVG coming from a bot is code: before drawing, it goes through an allowlist
 * of tags and attributes. The browser parser (`DOMParser`) assembles the tree,
 * we throw away everything that is not on the list and serialize it again — what comes out
 * from here is the only SVG that reaches DOM.
 *
 * Server defense (`limparBotoes`) is the first layer; this is the one that counts,
 * because this is where the markup becomes DOM.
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

/**
 * `href` only applies to the document itself (`#id`), never outside.
 */
const hrefLocal = (valor: string): boolean => valor.trim().startsWith("#");

/**
 * Returns the safe SVG, or `""` when there is nothing drawable left.
 *
 * @param markup String with the `<svg …>` announced by the bot.
 * @returns Markup with only tags/attributes from the allowlist.
 */
export function svgSeguro(markup: unknown): string {
  const bruto = String(markup ?? "").trim();
  if (!bruto.startsWith("<svg") || bruto.length > 2048) return "";
  // Outside the browser (SSR, test without DOM) there is no parser: nothing is drawn.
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

/**
 * Serializes only what passed in the allowlist (without depending on `outerHTML`).
 */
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

/**
 * Attribute that cannot go to DOM (event, outside the list, external href).
 */
function suspeito(atributo: Attr): boolean {
  const nome = atributo.name.toLowerCase();
  if (nome.startsWith("on")) return true;
  if (nome === "href" || nome === "xlink:href") return !hrefLocal(atributo.value);
  return !ATRIBUTOS_PERMITIDOS.has(nome);
}

/**
 * Remove tags outside the list (with the content) and suspicious attributes.
 */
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
