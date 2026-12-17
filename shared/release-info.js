// Human-friendly release highlights attached to each GitHub release as
// `info-release.yml`. Deliberately tiny and dependency-free: the format is a
// version plus one bullet list per language.
//
//   version: 2.15.0
//   pt:
//     - Texto amigável
//   en:
//     - Friendly text
//   es:
//     - Texto amigable

function normalizeLanguage(value) {
  const base = String(value ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return base === "pt" || base === "en" || base === "es" ? base : null;
}

function unquote(value) {
  const text = String(value ?? "").trim();
  if (text.length >= 2) {
    const first = text[0];
    const last = text[text.length - 1];
    if ((first === '"' || first === "'") && first === last) {
      const inner = text.slice(1, -1);
      return first === '"'
        ? inner.replace(/\\"/g, '"').replace(/\\\\/g, "\\")
        : inner.replace(/\\'/g, "'").replace(/\\\\/g, "\\");
    }
  }
  return text;
}

export function parseReleaseInfo(text) {
  const languages = {};
  let version = "";
  let current = null;

  for (const rawLine of String(text ?? "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, "");
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = line.length - line.trimStart().length;

    if (indent === 0) {
      const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(trimmed);
      if (!match) {
        current = null;
        continue;
      }
      const key = match[1].toLowerCase();
      const value = unquote(match[2]);
      if (key === "version") {
        version = value.replace(/^v/i, "");
        current = null;
        continue;
      }
      const language = normalizeLanguage(key);
      if (language && !value) {
        languages[language] ??= [];
        current = language;
        continue;
      }
      current = null;
      continue;
    }

    if (current) {
      const item = /^-\s+(.+)$/.exec(trimmed);
      if (item) {
        const value = unquote(item[1]);
        if (value) languages[current].push(value);
      }
    }
  }

  return { version, languages };
}

export function releaseInfoItems(info, language) {
  const requested = normalizeLanguage(language) ?? "pt";
  const languages = info?.languages ?? {};
  const items =
    languages[requested] ??
    languages.pt ??
    languages.en ??
    languages.es ??
    [];
  return Array.isArray(items) ? items : [];
}
