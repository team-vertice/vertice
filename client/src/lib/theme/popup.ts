const ROOT_ATTRIBUTES = [
  "style",
  "data-theme-profile",
  "data-theme-colorway",
  "data-theme-motion",
];

// The chat and stage are React portals, but each popup has its own document.
export function followPopupTheme(doc: Document): () => void {
  const selector = 'link[rel="stylesheet"], style';
  for (const existing of doc.head.querySelectorAll(selector)) existing.remove();
  doc.head.append(
    ...[...document.querySelectorAll(selector)].map((original) => {
      const copy = original.cloneNode(true);
      if (original instanceof HTMLLinkElement)
        (copy as HTMLLinkElement).href = original.href;
      return copy;
    }),
  );

  const root = document.documentElement;
  const sync = () => {
    for (const attr of ROOT_ATTRIBUTES) {
      const value = root.getAttribute(attr);
      if (value === null) doc.documentElement.removeAttribute(attr);
      else doc.documentElement.setAttribute(attr, value);
    }
    const id = "vertice-advanced-theme";
    const source = document.getElementById(id);
    const style = doc.getElementById(id);
    if (source) {
      if (!style) doc.head.append(source.cloneNode(true));
      else if (style.textContent !== source.textContent)
        style.textContent = source.textContent;
    } else {
      style?.remove();
    }
  };

  sync();
  const observer = new MutationObserver(sync);
  observer.observe(root, { attributeFilter: ROOT_ATTRIBUTES });
  return () => observer.disconnect();
}
