// Validation rules shared by the extension, its repository layer and the
// embedded MCP server. They mirror shared/theme.js so a theme accepted in the
// editor is also accepted here and vice versa.
"use strict";

const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const MAX_GIF_BYTES = 30 * 1024 * 1024;
const MAX_SOUND_BYTES = 2 * 1024 * 1024;

const SOUND_SLOTS = [
  "join",
  "move",
  "leave",
  "micOn",
  "micOff",
  "deafenOn",
  "deafenOff",
  "screen",
  "shake",
  "notification",
];

const IMAGE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
]);

const AUDIO_MIME = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/mp4",
]);

const IMAGE_MIME_BY_EXT = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
};

const IMAGE_EXT_BY_MIME = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

const AUDIO_MIME_BY_EXT = {
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
  m4a: "audio/mp4",
};

const AUDIO_EXT_BY_MIME = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
};

const ADVANCED_THEME_MOTIONS = [
  "none",
  "fade",
  "lift",
  "snap",
  "glide",
  "bloom",
  "reveal",
  "glint",
  "default",
];

const ADVANCED_THEME_PROFILES = [
  "aero7",
  "vista",
  "retro95",
  "xp",
  "aeroglass",
  "snow",
  "mac-classic",
];

const ADVANCED_THEME_COLORWAYS = [
  "pink",
  "white",
  "graphite",
  "metal",
  "black",
];

const ADVANCED_CSS_FUNCTIONS = new Set(
  (
    "calc min max clamp var rgb rgba hsl hsla oklab oklch color-mix " +
    "linear-gradient radial-gradient repeating-radial-gradient conic-gradient repeating-linear-gradient repeating-conic-gradient " +
    "blur brightness contrast saturate grayscale drop-shadow " +
    "translate translatex translatey scale rotate cubic-bezier steps polygon circle inset minmax repeat " +
    "is where not nth-child nth-of-type"
  ).split(" "),
);

const ASSET_REFERENCE = /url\(\s*(["']?)\[(\d+)\]\1\s*\)/gi;
const INLINE_DATA_IMAGE =
  /url\(\s*(["']?)data:image\/(?:png|jpeg|jpg|webp|avif|gif);base64,[a-z0-9+/]+=*\1\s*\)/gi;
const ASSET_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function cleanName(value, fallback = "file", limit = 160) {
  const text = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "-")
    .trim()
    .slice(0, limit);
  return text || fallback;
}

function cleanMime(value) {
  return String(value ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
}

function extensionOf(name) {
  const match = /\.([A-Za-z0-9]+)$/.exec(String(name ?? ""));
  return match ? match[1].toLowerCase() : "";
}

function imageMimeFromName(name, declared) {
  const mime = cleanMime(declared);
  if (IMAGE_MIME.has(mime)) return mime;
  return IMAGE_MIME_BY_EXT[extensionOf(name)] ?? "";
}

function imageExtFor(mime, name) {
  const normalized = cleanMime(mime);
  if (IMAGE_EXT_BY_MIME[normalized]) return IMAGE_EXT_BY_MIME[normalized];
  const ext = extensionOf(name);
  if (IMAGE_MIME_BY_EXT[ext]) return ext === "jpeg" ? "jpg" : ext;
  return "png";
}

function audioMimeFromName(name, declared) {
  const mime = cleanMime(declared);
  if (AUDIO_MIME.has(mime)) return mime;
  return AUDIO_MIME_BY_EXT[extensionOf(name)] ?? "";
}

function audioExtFor(mime, name) {
  const normalized = cleanMime(mime);
  if (AUDIO_EXT_BY_MIME[normalized]) return AUDIO_EXT_BY_MIME[normalized];
  const ext = extensionOf(name);
  if (AUDIO_MIME_BY_EXT[ext]) return ext;
  return "mp3";
}

function imageLimit(mime) {
  return mime === "image/gif" ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
}

function soundLimit() {
  return MAX_SOUND_BYTES;
}

function lineColumnAt(text, index) {
  const before = text.slice(0, Math.max(0, index));
  const lines = before.split(/\r?\n/);
  return {
    line: lines.length,
    column: (lines[lines.length - 1]?.length ?? 0) + 1,
  };
}

function diagnostic(text, index, message, code = "css") {
  return { message, code, ...lineColumnAt(text, index) };
}

function shortenCss(value, limit = 28) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function maskCssRegions(input, { comments = true, strings = true } = {}) {
  const out = input.split("");
  const blank = (start, end) => {
    for (let index = start; index < end; index += 1) {
      if (out[index] !== "\n" && out[index] !== "\r") out[index] = " ";
    }
  };
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === "/" && input[i + 1] === "*") {
      const end = input.indexOf("*/", i + 2);
      const stop = end === -1 ? input.length : end + 2;
      if (comments) blank(i, stop);
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < input.length) {
        if (input[j] === "\\") {
          j += 2;
          continue;
        }
        if (input[j] === quote) {
          j += 1;
          break;
        }
        if (input[j] === "\n" || input[j] === "\r") break;
        j += 1;
      }
      if (strings) blank(i, j);
      i = Math.max(j, i + 1);
      continue;
    }
    i += 1;
  }
  return out.join("");
}

function stripCssComments(input) {
  return String(input ?? "").replace(/\/\*[\s\S]*?\*\//g, " ");
}

function splitCssTopLevel(input, delimiter) {
  const parts = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "/" && input[i + 1] === "*") {
      const end = input.indexOf("*/", i + 2);
      i = end === -1 ? input.length : end + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < input.length) {
        if (input[i] === "\\") i += 1;
        else if (input[i] === quote) break;
        else if (input[i] === "\n" || input[i] === "\r") break;
        i += 1;
      }
      continue;
    }
    if (ch === "(" || ch === "[") depth += 1;
    else if ((ch === ")" || ch === "]") && depth > 0) depth -= 1;
    else if (ch === delimiter && depth === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

function maskCssValueForColors(value) {
  const out = value.split("");
  const blank = (start, end) => {
    for (let index = start; index < end; index += 1) {
      if (out[index] !== "\n" && out[index] !== "\r") out[index] = " ";
    }
  };
  let i = 0;
  while (i < value.length) {
    const ch = value[i];
    if (ch === "/" && value[i + 1] === "*") {
      const end = value.indexOf("*/", i + 2);
      const stop = end === -1 ? value.length : end + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < value.length) {
        if (value[j] === "\\") {
          j += 2;
          continue;
        }
        if (value[j] === quote) {
          j += 1;
          break;
        }
        if (value[j] === "\n" || value[j] === "\r") break;
        j += 1;
      }
      blank(i, j);
      i = Math.max(j, i + 1);
      continue;
    }
    if (
      (ch === "u" || ch === "U") &&
      /^url\(/i.test(value.slice(i, i + 4)) &&
      (i === 0 || !/[\w-]/.test(value[i - 1]))
    ) {
      let j = i + 4;
      let depth = 1;
      let quote = "";
      while (j < value.length && depth > 0) {
        const current = value[j];
        if (quote) {
          if (current === "\\") j += 2;
          else {
            if (current === quote) quote = "";
            j += 1;
          }
          continue;
        }
        if (current === '"' || current === "'") {
          quote = current;
          j += 1;
          continue;
        }
        if (current === "(") depth += 1;
        else if (current === ")") depth -= 1;
        j += 1;
      }
      blank(i, j);
      i = j;
      continue;
    }
    i += 1;
  }
  return out.join("");
}

function validateCssSyntax(text, fail) {
  const len = text.length;
  let i = 0;

  const messageAt = (index, message, code = "syntax", severity) =>
    fail(index, message, code, severity);
  const isWhitespace = (ch) =>
    ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";

  function skipComment() {
    const start = i;
    i += 2;
    const end = text.indexOf("*/", i);
    if (end === -1) {
      messageAt(start, "Comentário CSS não fechado: falta */.");
      i = len;
      return;
    }
    i = end + 2;
  }

  function skipString() {
    const start = i;
    const quote = text[i];
    i += 1;
    while (i < len) {
      const ch = text[i];
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === quote) {
        i += 1;
        return;
      }
      if (ch === "\n" || ch === "\r") {
        messageAt(start, "String CSS não fechada: falta fechar as aspas.");
        return;
      }
      i += 1;
    }
    messageAt(start, "String CSS não fechada: falta fechar as aspas.");
  }

  function skipTrivia() {
    while (i < len) {
      const ch = text[i];
      if (isWhitespace(ch)) {
        i += 1;
        continue;
      }
      if (ch === "/" && text[i + 1] === "*") {
        skipComment();
        continue;
      }
      if (ch === "*" && text[i + 1] === "/") {
        messageAt(i, "Comentário CSS fecha */ sem abertura /*.");
        i += 2;
        continue;
      }
      if (ch === "/" && text[i + 1] === "/") {
        messageAt(i, "Comentário // não é válido em CSS; use /* ... */.");
        while (i < len && text[i] !== "\n") i += 1;
        continue;
      }
      break;
    }
  }

  function reportClose(stack, ch, index) {
    const top = stack[stack.length - 1];
    if (top && top.close === ch) {
      stack.pop();
      return;
    }
    if (top) {
      messageAt(
        index,
        `Fechamento ${ch} não corresponde a ${top.open} aberto.`,
      );
    } else {
      messageAt(index, `Fechamento ${ch} sem abertura correspondente.`);
    }
  }

  function reportUnclosed(stack) {
    const top = stack[stack.length - 1];
    if (top)
      messageAt(
        top.index,
        `${top.open} não fechado: falta ${top.close}.`,
      );
  }

  function scanUntilTopLevel(stopChars) {
    const start = i;
    const stack = [];
    let stoppedBy = "";
    while (i < len) {
      const ch = text[i];
      if (ch === "/" && text[i + 1] === "*") {
        skipComment();
        continue;
      }
      if (ch === '"' || ch === "'") {
        skipString();
        continue;
      }
      if (ch === "(" || ch === "[") {
        stack.push({ open: ch, close: ch === "(" ? ")" : "]", index: i });
        i += 1;
        continue;
      }
      if (ch === ")" || ch === "]") {
        reportClose(stack, ch, i);
        i += 1;
        continue;
      }
      if (stopChars.includes(ch)) {
        if (stack.length) reportUnclosed(stack);
        stoppedBy = ch;
        break;
      }
      i += 1;
    }
    if (!stoppedBy && stack.length) reportUnclosed(stack);
    return { start, end: i, stoppedBy };
  }

  function skipBalancedBlock() {
    const openIndex = i;
    let depth = 0;
    while (i < len) {
      const ch = text[i];
      if (ch === "/" && text[i + 1] === "*") {
        skipComment();
        continue;
      }
      if (ch === '"' || ch === "'") {
        skipString();
        continue;
      }
      if (ch === "{") {
        depth += 1;
        i += 1;
        continue;
      }
      if (ch === "}") {
        depth -= 1;
        i += 1;
        if (depth <= 0) return;
        continue;
      }
      i += 1;
    }
    messageAt(openIndex, "Bloco CSS não fechado: falta }.");
  }

  function validateSelectorList(raw, openIndex) {
    if (!stripCssComments(raw).trim()) {
      messageAt(openIndex, "Seletor vazio antes de {.", "selector");
      return;
    }
    const parts = splitCssTopLevel(raw, ",");
    if (parts.some((part) => !stripCssComments(part).trim())) {
      messageAt(
        openIndex,
        "Lista de seletores inválida: vírgula sobrando antes de {.",
        "selector",
      );
    }
  }

  function validateKeyframeList(raw, openIndex) {
    const parts = splitCssTopLevel(raw, ",").map((part) =>
      stripCssComments(part).trim(),
    );
    const valid =
      parts.length > 0 &&
      parts.every((part) =>
        /^(?:from|to|(?:\d+(?:\.\d+)?|\.\d+)%)$/i.test(part),
      );
    if (!valid) {
      messageAt(
        openIndex,
        `Seletor de @keyframes inválido: "${shortenCss(raw)}". Use from, to ou porcentagens (ex.: 50%).`,
        "keyframes",
      );
    }
  }

  function validateDeclarationValue(raw, offset) {
    const stack = [];
    let sawTopComma = false;
    let lastTopComma = -1;
    let segmentHasContent = false;
    let j = 0;
    while (j < raw.length) {
      const ch = raw[j];
      if (ch === "/" && raw[j + 1] === "*") {
        const end = raw.indexOf("*/", j + 2);
        j = end === -1 ? raw.length : end + 2;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const quote = ch;
        j += 1;
        while (j < raw.length) {
          if (raw[j] === "\\") {
            j += 2;
            continue;
          }
          if (raw[j] === quote) {
            j += 1;
            break;
          }
          if (raw[j] === "\n" || raw[j] === "\r") break;
          j += 1;
        }
        if (stack.length === 0) segmentHasContent = true;
        continue;
      }
      if (ch === "(" || ch === "[") {
        stack.push(ch);
        segmentHasContent = true;
        j += 1;
        continue;
      }
      if (ch === ")" || ch === "]") {
        if (stack.length) stack.pop();
        j += 1;
        continue;
      }
      if (stack.length === 0) {
        if (ch === ",") {
          if (!segmentHasContent) {
            messageAt(
              offset + j,
              "Vírgula sobrando no valor da declaração.",
              "declaration",
            );
          }
          sawTopComma = true;
          lastTopComma = j;
          segmentHasContent = false;
          j += 1;
          continue;
        }
        if (ch === "!") {
          if (!/^!\s*important\b/i.test(raw.slice(j))) {
            messageAt(
              offset + j,
              'O caractere "!" só é válido em !important, que não é permitido nos temas.',
              "declaration",
            );
          }
          j += 1;
          continue;
        }
        if (!isWhitespace(ch)) segmentHasContent = true;
      }
      j += 1;
    }
    if (sawTopComma && !segmentHasContent) {
      messageAt(
        offset + lastTopComma,
        "Vírgula sobrando no final do valor da declaração.",
        "declaration",
      );
    }
    const masked = maskCssValueForColors(raw);
    for (const match of masked.matchAll(/#([A-Za-z0-9_-]*)/g)) {
      const token = match[1] ?? "";
      if (
        !/^[0-9a-fA-F]+$/.test(token) ||
        ![3, 4, 6, 8].includes(token.length)
      ) {
        messageAt(
          offset + (match.index ?? 0),
          `Cor hexadecimal inválida: "#${shortenCss(token, 12)}". Use #RGB, #RGBA, #RRGGBB ou #RRGGBBAA.`,
          "value",
        );
      }
    }
  }

  function parseDeclaration() {
    const start = i;
    let colon = -1;
    let secondColon = -1;
    let braceIndex = -1;
    let stop = "";
    const stack = [];
    while (i < len) {
      const ch = text[i];
      if (ch === "/" && text[i + 1] === "*") {
        skipComment();
        continue;
      }
      if (ch === '"' || ch === "'") {
        skipString();
        continue;
      }
      if (ch === "(" || ch === "[") {
        stack.push({ open: ch, close: ch === "(" ? ")" : "]", index: i });
        i += 1;
        continue;
      }
      if (ch === ")" || ch === "]") {
        reportClose(stack, ch, i);
        i += 1;
        continue;
      }
      if (stack.length === 0) {
        if (ch === "/" && text[i + 1] === "/") {
          messageAt(i, "Comentário // não é válido em CSS; use /* ... */.");
          i += 1;
          continue;
        }
        if (ch === ":") {
          if (colon === -1) colon = i;
          else if (secondColon === -1) secondColon = i;
          i += 1;
          continue;
        }
        if (ch === "{") {
          braceIndex = i;
          break;
        }
        if (ch === ";") {
          stop = ";";
          break;
        }
        if (ch === "}") {
          stop = "}";
          break;
        }
      }
      i += 1;
    }
    if (stack.length) reportUnclosed(stack);
    if (braceIndex >= 0) {
      if (colon < 0) {
        messageAt(
          start,
          "Seletores aninhados não são suportados; use um seletor completo.",
          "syntax",
        );
        i = braceIndex;
        skipBalancedBlock();
        return;
      }
      messageAt(
        braceIndex,
        "Bloco { inesperado no valor de uma declaração.",
        "syntax",
      );
      i = braceIndex;
      skipBalancedBlock();
      return;
    }
    const end = i;
    if (stop === ";") i += 1;
    const raw = text.slice(start, end);
    if (!stripCssComments(raw).trim()) return;
    if (colon < 0) {
      messageAt(
        start,
        'Declaração CSS inválida: falta ":" entre a propriedade e o valor.',
        "declaration",
      );
      return;
    }
    const property = stripCssComments(text.slice(start, colon)).trim();
    if (!property) {
      messageAt(colon, 'Propriedade CSS ausente antes de ":".', "declaration");
      return;
    }
    if (!/^(?:--[A-Za-z0-9_-]+|-?[A-Za-z_][A-Za-z0-9_-]*)$/.test(property)) {
      messageAt(
        start,
        `Propriedade CSS inválida: "${shortenCss(property)}".`,
        "declaration",
      );
      return;
    }
    const valueRaw = text.slice(colon + 1, end);
    if (!stripCssComments(valueRaw).trim()) {
      if (property.startsWith("--")) return;
      messageAt(
        colon,
        `A propriedade "${property}" está sem valor e será ignorada.`,
        "empty-value",
        "warning",
      );
      return;
    }
    if (secondColon >= 0) {
      messageAt(
        secondColon,
        "Dois-pontos inesperado no valor; provavelmente falta um ; antes da próxima declaração.",
        "declaration",
      );
      return;
    }
    validateDeclarationValue(valueRaw, colon + 1);
  }

  function parseDeclarationBlock(openIndex) {
    while (i < len) {
      skipTrivia();
      if (i >= len) break;
      const ch = text[i];
      if (ch === "}") {
        i += 1;
        return;
      }
      if (ch === ";") {
        i += 1;
        continue;
      }
      if (ch === "@") {
        messageAt(
          i,
          "Regras @ devem ficar no nível principal do CSS, fora de blocos de declarações.",
        );
        i += 1;
        while (i < len && /[\w-]/.test(text[i])) i += 1;
        const skipped = scanUntilTopLevel(["{", ";", "}"]);
        if (skipped.stoppedBy === "{") skipBalancedBlock();
        else if (skipped.stoppedBy === ";") i += 1;
        continue;
      }
      parseDeclaration();
    }
    messageAt(openIndex, "Bloco CSS não fechado: falta }.");
  }

  function parseKeyframesBlock(openIndex) {
    while (true) {
      skipTrivia();
      if (i >= len) {
        messageAt(openIndex, "Bloco @keyframes não fechado: falta }.");
        return;
      }
      const ch = text[i];
      if (ch === "}") {
        i += 1;
        return;
      }
      if (ch === ";") {
        messageAt(
          i,
          "Ponto e vírgula inesperado dentro de @keyframes.",
          "keyframes",
        );
        i += 1;
        continue;
      }
      if (ch === "@") {
        messageAt(
          i,
          "Regras @ não são permitidas dentro de @keyframes.",
          "keyframes",
        );
        i += 1;
        while (i < len && /[\w-]/.test(text[i])) i += 1;
        const skipped = scanUntilTopLevel(["{", ";", "}"]);
        if (skipped.stoppedBy === "{") skipBalancedBlock();
        else if (skipped.stoppedBy === ";") i += 1;
        continue;
      }
      const start = i;
      const scan = scanUntilTopLevel(["{", ";", "}"]);
      if (scan.stoppedBy === "{") {
        const openFrame = i;
        validateKeyframeList(text.slice(start, openFrame), openFrame);
        i += 1;
        parseDeclarationBlock(openFrame);
        continue;
      }
      if (scan.stoppedBy === ";") {
        messageAt(
          start,
          "Seletor de @keyframes sem bloco { ... }.",
          "keyframes",
        );
        i += 1;
        continue;
      }
      if (scan.stoppedBy === "}") {
        messageAt(
          start,
          "Seletor de @keyframes sem bloco { ... } antes de }.",
          "keyframes",
        );
        return;
      }
      messageAt(
        start,
        "Seletor de @keyframes sem bloco { ... }.",
        "keyframes",
      );
      return;
    }
  }

  function parseAtRule() {
    const start = i;
    i += 1;
    const nameStart = i;
    while (i < len && /[\w-]/.test(text[i])) i += 1;
    const name = text.slice(nameStart, i).toLowerCase();
    if (!name) messageAt(start, "Nome de regra @ inválido.", "at-rule");
    const preludeStart = i;
    const scan = scanUntilTopLevel(["{", ";", "}"]);
    const allowed = ["keyframes", "media", "supports"].includes(name);
    if (scan.stoppedBy === "}") {
      if (allowed)
        messageAt(
          start,
          `A regra @${name} está incompleta: falta o bloco { ... }.`,
          "at-rule",
        );
      return;
    }
    if (scan.stoppedBy === ";") {
      if (allowed)
        messageAt(
          start,
          `A regra @${name} exige um bloco { ... }.`,
          "at-rule",
        );
      i += 1;
      return;
    }
    if (!scan.stoppedBy) {
      if (allowed)
        messageAt(
          start,
          `A regra @${name} está incompleta: falta o bloco { ... }.`,
          "at-rule",
        );
      return;
    }
    const openIndex = i;
    const prelude = stripCssComments(
      text.slice(preludeStart, openIndex),
    ).trim();
    if (name === "keyframes") {
      if (!prelude)
        messageAt(
          openIndex,
          "A regra @keyframes exige um nome (vt-theme-...).",
          "keyframes",
        );
      i += 1;
      parseKeyframesBlock(openIndex);
      return;
    }
    if (name === "media" || name === "supports") {
      if (!prelude)
        messageAt(
          openIndex,
          `A regra @${name} exige uma condição antes de {.`,
          "at-rule",
        );
      i += 1;
      parseRuleList("group", openIndex);
      return;
    }
    skipBalancedBlock();
  }

  function parseStyleRule(context) {
    const start = i;
    const scan = scanUntilTopLevel(["{", ";", "}"]);
    if (scan.stoppedBy === "{") {
      const openIndex = i;
      validateSelectorList(text.slice(start, openIndex), openIndex);
      i += 1;
      parseDeclarationBlock(openIndex);
      return;
    }
    if (scan.stoppedBy === ";") {
      if (stripCssComments(text.slice(start, i)).trim())
        messageAt(start, "Regra CSS sem bloco { ... }.");
      i += 1;
      return;
    }
    if (scan.stoppedBy === "}") {
      messageAt(
        start,
        "Regra CSS sem bloco { ... } antes de }.",
      );
      if (context === "top") i += 1;
      return;
    }
    if (stripCssComments(text.slice(start, i)).trim())
      messageAt(start, "Regra CSS sem bloco { ... }.");
  }

  function parseRuleList(context, openIndex = 0) {
    while (true) {
      skipTrivia();
      if (i >= len) {
        if (context !== "top")
          messageAt(openIndex, "Bloco CSS não fechado: falta }.");
        return;
      }
      const ch = text[i];
      if (ch === "}") {
        if (context === "top") {
          messageAt(i, "Chave } sem bloco aberto.");
          i += 1;
          continue;
        }
        i += 1;
        return;
      }
      if (ch === ";") {
        if (context === "top")
          messageAt(i, "Ponto e vírgula ; inesperado no nível principal.");
        i += 1;
        continue;
      }
      if (ch === "@") {
        parseAtRule();
        continue;
      }
      parseStyleRule(context);
    }
  }

  parseRuleList("top");
}

/**
 * Validates advanced theme CSS exactly like the app's scopedThemeCss.
 * `imageCount` limits `url([n])` references.
 */
function validateAdvancedCss(input, imageCount = Number.MAX_SAFE_INTEGER) {
  const original = typeof input === "string" ? input : "";
  const diagnostics = [];
  const fail = (index, message, code = "css", severity) => {
    const item = diagnostic(original, index, message, code);
    if (severity) item.severity = severity;
    diagnostics.push(item);
  };

  validateCssSyntax(original, fail);

  const withoutComments = maskCssRegions(original, {
    comments: true,
    strings: false,
  });
  const plain = maskCssRegions(original, {
    comments: true,
    strings: true,
  });
  const css = withoutComments.trim();
  if (!css)
    return {
      ok: diagnostics.every((item) => item.severity === "warning"),
      css: original,
      diagnostics,
    };

  const forbidden = /[\\<]|!\s*important/i.exec(withoutComments);
  if (forbidden) {
    fail(
      forbidden.index,
      "Use apenas CSS local, sem tags, escapes ou !important.",
      "forbidden",
    );
  }

  for (const match of plain.matchAll(/@([\w-]+)/g)) {
    const rule = String(match[1] ?? "").toLowerCase();
    if (!["keyframes", "media", "supports"].includes(rule))
      fail(
        match.index ?? 0,
        `A regra @${rule} não é permitida; use apenas @keyframes, @media e @supports.`,
        "at-rule",
      );
  }

  for (const match of plain.matchAll(/@keyframes\s+([^\s{]+)/gi)) {
    if (!/^vt-theme-[\w-]+$/.test(match[1] ?? ""))
      fail(
        match.index ?? 0,
        "Nomes de @keyframes devem começar com vt-theme-.",
        "keyframes",
      );
  }

  for (const match of plain.matchAll(/var\(\s*(?!\s*--)/gi)) {
    fail(
      match.index ?? 0,
      "var() exige uma custom property --nome como primeiro argumento. Para usar uma cor direta, escreva o valor sem var() (ex.: background-color: #ff0000;).",
      "var",
    );
  }

  const assetSource = withoutComments;
  for (const match of assetSource.matchAll(ASSET_REFERENCE)) {
    const index = Number(match[2]);
    if (!Number.isInteger(index) || index < 0 || index >= imageCount)
      fail(
        match.index ?? 0,
        `url([${match[2]}]) referencia uma imagem que não existe (índices disponíveis: ${
          imageCount > 0 ? `0–${imageCount - 1}` : "nenhum"
        }).`,
        "asset",
      );
  }

  const functionText = maskCssRegions(
    assetSource
      .replace(INLINE_DATA_IMAGE, (match) => " ".repeat(match.length))
      .replace(ASSET_REFERENCE, (match) => " ".repeat(match.length)),
    { comments: false, strings: true },
  );
  for (const match of functionText.matchAll(/([\w-]+)\(/g)) {
    const name = String(match[1] ?? "").toLowerCase();
    if (!ADVANCED_CSS_FUNCTIONS.has(name))
      fail(
        match.index ?? 0,
        name === "url"
          ? "url() permite apenas url([n]) para imagens do tema ou data:image base64 local."
          : `Função CSS não permitida: ${name}(). Use apenas funções locais e url([n]).`,
        "function",
      );
  }

  diagnostics.sort(
    (a, b) => a.line - b.line || a.column - b.column,
  );
  return {
    ok: diagnostics.every((item) => item.severity === "warning"),
    css: original,
    diagnostics,
  };
}

function imageRefCount(css) {
  return [
    ...String(css ?? "").matchAll(ASSET_REFERENCE),
  ].map((match) => Number(match[2]));
}

module.exports = {
  MAX_IMAGE_BYTES,
  MAX_GIF_BYTES,
  MAX_SOUND_BYTES,
  SOUND_SLOTS,
  IMAGE_MIME,
  AUDIO_MIME,
  IMAGE_MIME_BY_EXT,
  IMAGE_EXT_BY_MIME,
  AUDIO_MIME_BY_EXT,
  AUDIO_EXT_BY_MIME,
  ADVANCED_THEME_MOTIONS,
  ADVANCED_THEME_PROFILES,
  ADVANCED_THEME_COLORWAYS,
  ASSET_REFERENCE,
  ASSET_ID,
  cleanName,
  cleanMime,
  extensionOf,
  imageMimeFromName,
  imageExtFor,
  audioMimeFromName,
  audioExtFor,
  imageLimit,
  soundLimit,
  lineColumnAt,
  validateAdvancedCss,
  imageRefCount,
};
