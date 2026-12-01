/**
 * SVG coming from a bot is code: before drawing, it goes through an allowlist
 * of tags and attributes. The browser parser (`DOMParser`) assembles the tree,
 * we throw away everything that is not on the list and serialize it again — what
 * comes out of here is the only SVG that reaches the DOM.
 *
 * The server defense (`limparBotoes`) is the first layer; this is the one that
 * counts, because this is where the markup becomes DOM.
 */
const ALLOWED_TAGS = new Set([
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

const ALLOWED_ATTRIBUTES = new Set([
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
const isLocalHref = (value: string): boolean => value.trim().startsWith("#");

/**
 * Returns the safe SVG, or `""` when there is nothing drawable left.
 *
 * @param markup String with the `<svg …>` announced by the bot.
 * @returns Markup with only tags/attributes from the allowlist.
 */
export function sanitizeSvg(markup: unknown): string {
  const raw = String(markup ?? "").trim();
  if (!raw.startsWith("<svg") || raw.length > 2048) return "";
  // Outside the browser (SSR, test without DOM) there is no parser: nothing is drawn.
  if (typeof DOMParser === "undefined") return "";

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(raw, "image/svg+xml");
  } catch {
    return "";
  }
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg") return "";
  if (doc.querySelector("parsererror")) return "";

  cleanTree(root);
  const output = serialize(root);
  return output.startsWith("<svg") && root.children.length ? output : "";
}

const escape = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Serializes only what passed in the allowlist (without depending on `outerHTML`).
 */
function serialize(node: Element): string {
  const name = node.nodeName.toLowerCase();
  const attributes = [...node.attributes]
    .filter((attribute) => !isSuspicious(attribute))
    .map((attribute) => ` ${attribute.name}="${escape(attribute.value)}"`)
    .join("");
  const children = [...node.children]
    .filter((child) => ALLOWED_TAGS.has(child.nodeName.toLowerCase()))
    .map(serialize)
    .join("");
  return `<${name}${attributes}>${children}</${name}>`;
}

/**
 * Attribute that cannot go to the DOM (event, outside the list, external href).
 */
function isSuspicious(attribute: Attr): boolean {
  const name = attribute.name.toLowerCase();
  if (name.startsWith("on")) return true;
  if (name === "href" || name === "xlink:href") return !isLocalHref(attribute.value);
  return !ALLOWED_ATTRIBUTES.has(name);
}

/**
 * Removes tags outside the list (with their content) and suspicious attributes.
 */
function cleanTree(node: Element): void {
  for (const child of [...node.children]) {
    if (!ALLOWED_TAGS.has(child.nodeName.toLowerCase())) {
      child.remove();
      continue;
    }
    cleanTree(child);
  }
  for (const attribute of [...node.attributes])
    if (isSuspicious(attribute)) node.removeAttribute(attribute.name);
}
