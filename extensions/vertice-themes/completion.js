// Autocomplete for Vértice theme CSS (styles.vertice-theme):
// - classes and CSS custom properties from the app
// - url([n]) references backed by the theme's indexed images
// - @keyframes/@media/@supports snippets and animation keyframes
"use strict";

const reference = require("./lib/css-reference.json");

const CLASSES = Array.isArray(reference.classes) ? reference.classes : [];
const VARIABLES = Array.isArray(reference.variables)
  ? reference.variables
  : [];
const KEYFRAMES = Array.isArray(reference.keyframes) ? reference.keyframes : [];

function formatSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function createCompletionProvider(vscode, { getStateForDocument } = {}) {
  const Item = vscode.CompletionItem;
  const Kind = vscode.CompletionItemKind || {};
  const Snippet = vscode.SnippetString;

  const kind = (name, fallback) => Kind[name] ?? fallback;

  function makeRange(document, startOffset, position) {
    const start = Math.max(0, Math.min(startOffset, document.offsetAt(position)));
    return new vscode.Range(
      document.positionAt(start),
      document.positionAt(document.offsetAt(position)),
    );
  }

  function item(label, itemKind, insertText, options = {}) {
    const completion = new Item(label, itemKind);
    completion.insertText = insertText;
    if (options.range) completion.range = options.range;
    if (options.filterText) completion.filterText = options.filterText;
    if (options.sortText) completion.sortText = options.sortText;
    if (options.detail) completion.detail = options.detail;
    if (options.documentation) completion.documentation = options.documentation;
    return completion;
  }

  function snippet(text) {
    return Snippet ? new Snippet(text) : text;
  }

  function themeImages(document) {
    const state = getStateForDocument?.(document);
    const images = state?.index?.images;
    return Array.isArray(images) ? images : [];
  }

  return {
    provideCompletionItems(document, position) {
      const text = document.getText();
      const offset = document.offsetAt(position);
      const before = text.slice(0, offset);
      const after = text.slice(offset);
      const lineStart = before.lastIndexOf("\n") + 1;
      const linePrefix = before.slice(lineStart);
      const afterTrim = after.replace(/^\s+/, "");
      const nextClosingParen = afterTrim.startsWith(")");
      const nextClosingBracket = afterTrim.startsWith("]");

      // Comments cannot contain meaningful completions.
      const openComment = before.lastIndexOf("/*");
      const closeComment = before.lastIndexOf("*/");
      if (openComment > closeComment) return [];

      const images = themeImages(document);

      // 1. url( ... ) -> indexed image suggestions: url([0]).
      const inUrlParen = /url\(\s*["']?$/i.test(linePrefix);
      const inUrlBracket = /url\(\s*["']?\[\s*\d*$/i.test(linePrefix);
      if ((inUrlParen || inUrlBracket) && images.length) {
        if (inUrlParen) {
          return images.map((image) =>
            item(
              `[${image.index}] ${image.name}`,
              kind("File", kind("Value", 12)),
              `[${image.index}]${nextClosingParen ? "" : ")"}`,
              {
                range: makeRange(document, offset, position),
                filterText: `[${image.index}] ${image.name}`,
                sortText: `0-${String(image.index).padStart(3, "0")}`,
                detail: `${image.mime || "imagem"} · ${formatSize(image.size)}`,
                documentation: `Referência url([${image.index}]) para ${image.name}`,
              },
            ),
          );
        }
        const bracketIndex = linePrefix.lastIndexOf("[");
        const typed = linePrefix.slice(bracketIndex + 1);
        const startOffset = offset - typed.length;
        return images.map((image) => {
          const insertText = nextClosingBracket
            ? String(image.index)
            : `${image.index}]${nextClosingParen ? "" : ")"}`;
          return item(
            `[${image.index}] ${image.name}`,
            kind("File", kind("Value", 12)),
            insertText,
            {
              range: makeRange(document, startOffset, position),
              filterText: `${image.index} ${image.name}`,
              sortText: `0-${String(image.index).padStart(3, "0")}`,
              detail: `${image.mime || "imagem"} · ${formatSize(image.size)}`,
              documentation: `Referência url([${image.index}]) para ${image.name}`,
            },
          );
        });
      }

      // 2. Custom properties: var(--..., --foo: etc.
      const varCallWithToken = /var\(\s*["']?--[\w-]*$/i.test(linePrefix);
      const customPropertyToken = /--[\w-]*$/.exec(linePrefix);
      if (
        customPropertyToken &&
        varCallWithToken &&
        VARIABLES.length
      ) {
        const token = customPropertyToken[0];
        const startOffset = offset - token.length;
        const close = nextClosingParen ? "" : ")";
        return VARIABLES.map((variable, index) =>
          item(
            variable.name,
            kind("Variable", kind("Property", 6)),
            `${variable.name}${close}`,
            {
              range: makeRange(document, startOffset, position),
              filterText: variable.name,
              sortText: `1-${String(index).padStart(3, "0")}`,
              detail: variable.value ? `= ${variable.value}` : "variável do tema",
              documentation:
                variable.description ||
                `Custom property ${variable.name} disponível no CSS do Vértice`,
            },
          ),
        );
      }

      if (/var\(\s*["']?$/i.test(linePrefix) && VARIABLES.length) {
        const close = nextClosingParen ? "" : ")";
        return VARIABLES.map((variable, index) =>
          item(
            variable.name,
            kind("Variable", kind("Property", 6)),
            `${variable.name}${close}`,
            {
              range: makeRange(document, offset, position),
              filterText: variable.name,
              sortText: `1-${String(index).padStart(3, "0")}`,
              detail: variable.value ? `= ${variable.value}` : "variável do tema",
              documentation:
                variable.description ||
                `Custom property ${variable.name} disponível no CSS do Vértice`,
            },
          ),
        );
      }

      // Typing `v`, `va` or `var` -> suggest full var(--name) items.
      const varWord = /(?:^|[^\w-])(v|va|var)$/i.exec(linePrefix);
      if (varWord && VARIABLES.length) {
        const startOffset = offset - varWord[1].length;
        return VARIABLES.map((variable, index) =>
          item(
            `var(${variable.name})`,
            kind("Function", 2),
            `var(${variable.name})`,
            {
              range: makeRange(document, startOffset, position),
              filterText: `var(${variable.name})`,
              sortText: `1-${String(index).padStart(3, "0")}`,
              detail: variable.value ? `= ${variable.value}` : "variável do tema",
              documentation:
                variable.description ||
                `Custom property ${variable.name} disponível no CSS do Vértice`,
            },
          ),
        );
      }

      // 3. At-rules: @keyframes vt-theme-*, @media, @supports.
      const atToken = /@[\w-]*$/.exec(linePrefix);
      if (atToken) {
        const startOffset = offset - atToken[0].length;
        const items = [
          item(
            "@keyframes vt-theme-…",
            kind("Snippet", 15),
            snippet(
              "@keyframes vt-theme-${1:name} {\n  from { ${2:opacity: 0;} }\n  to { ${3:opacity: 1;} }\n}",
            ),
            {
              range: makeRange(document, startOffset, position),
              filterText: "@keyframes",
              sortText: "0-1",
              detail: "Animação personalizada do tema",
              documentation:
                "Nomes de @keyframes precisam começar com vt-theme-.",
            },
          ),
          item(
            "@media (prefers-reduced-motion: reduce)",
            kind("Snippet", 15),
            snippet(
              "@media (prefers-reduced-motion: reduce) {\n  ${1:.app-shell *} {\n    animation: none;\n    transition: none;\n  }\n}",
            ),
            {
              range: makeRange(document, startOffset, position),
              filterText: "@media",
              sortText: "0-2",
              detail: "Media query permitida",
            },
          ),
          item(
            "@supports",
            kind("Snippet", 15),
            snippet("@supports (${1:property}: ${2:value}) {\n  ${3}\n}"),
            {
              range: makeRange(document, startOffset, position),
              filterText: "@supports",
              sortText: "0-3",
              detail: "Feature query permitida",
            },
          ),
        ];
        return items;
      }

      // 4. Animation name values / @keyframes name.
      if (
        /animation(-name)?\s*:\s*[\w-]*$/i.test(linePrefix) ||
        /@keyframes\s+[\w-]*$/i.test(linePrefix)
      ) {
        const token = /[\w-]*$/.exec(linePrefix)?.[0] ?? "";
        const startOffset = offset - token.length;
        const names = new Set(KEYFRAMES);
        for (const name of [
          "vertice-theme-fade",
          "vertice-theme-lift",
          "vertice-theme-snap",
          "vertice-theme-glide",
          "vertice-theme-bloom",
          "vertice-theme-reveal",
          "vertice-theme-glint",
        ])
          names.add(name);
        const items = [...names].sort().map((name, index) =>
          item(name, kind("Value", 12), name, {
            range: makeRange(document, startOffset, position),
            filterText: name,
            sortText: `2-${String(index).padStart(3, "0")}`,
            detail: "@keyframes",
            documentation: `Animação ${name}`,
          }),
        );
        items.unshift(
          item(
            "vt-theme-…",
            kind("Snippet", 15),
            snippet("vt-theme-${1:name}"),
            {
              range: makeRange(document, startOffset, position),
              filterText: "vt-theme",
              sortText: "0-0",
              detail: "Criar/usar nome de animação vt-theme-*",
              documentation:
                "Keyframes personalizados do tema devem começar com vt-theme-.",
            },
          ),
        );
        return items;
      }

      // 5. General url([n]) suggestion when typing `url`.
      if (/(?:^|[^\w-])url$/i.test(linePrefix) && images.length) {
        const startOffset = offset - 3;
        return images.map((image) =>
          item(
            `url([${image.index}]) — ${image.name}`,
            kind("Function", 2),
            `url([${image.index}])`,
            {
              range: makeRange(document, startOffset, position),
              filterText: `url([${image.index}])`,
              sortText: `0-${String(image.index).padStart(3, "0")}`,
              detail: `${image.mime || "imagem"} · ${formatSize(image.size)}`,
              documentation: `Referência url([${image.index}]) para ${image.name}`,
            },
          ),
        );
      }

      // 6. Selectors/classes from the app's stylesheets.
      const segmentStart =
        Math.max(
          before.lastIndexOf("{"),
          before.lastIndexOf("}"),
          before.lastIndexOf(";"),
        ) + 1;
      const segment = before.slice(segmentStart);
      const declarationValue = /^\s*[A-Za-z-]+\s*:/.test(segment);
      const openBraces =
        (before.match(/\{/g) || []).length -
        (before.match(/\}/g) || []).length;
      const dotMatch = /(?:^|[^\w-])\.([A-Za-z_-][\w-]*)?$/.exec(linePrefix);
      const selectorContext =
        !declarationValue &&
        (Boolean(dotMatch) ||
          openBraces <= 0 ||
          /[.#:,>+~*]/.test(segment));
      if (selectorContext && CLASSES.length) {
        const typed = dotMatch?.[1] ?? "";
        const identMatch = dotMatch
          ? null
          : /([A-Za-z_-][\w-]*)?$/.exec(linePrefix);
        const prefix = dotMatch ? typed : identMatch?.[1] ?? "";
        const startOffset = offset - prefix.length;
        const lower = prefix.toLowerCase();
        const matches = lower
          ? CLASSES.filter((name) => name.toLowerCase().includes(lower))
          : CLASSES;
        return matches.slice(0, 400).map((name, index) =>
          item(
            `.${name}`,
            kind("Class", kind("Value", 12)),
            dotMatch ? name : `.${name}`,
            {
              range: makeRange(document, startOffset, position),
              filterText: name,
              sortText: `3-${String(index).padStart(3, "0")}`,
              detail: "Classe do Vértice",
              documentation: `Classe .${name} usada nos componentes do app. O CSS do tema é escopado em .app-shell.`,
            },
          ),
        );
      }

      return [];
    },
  };
}

module.exports = {
  createCompletionProvider,
  reference,
};
