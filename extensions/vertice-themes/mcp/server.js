#!/usr/bin/env node
// Lightweight MCP server embedded in the Vértice Temas extension. It speaks
// JSON-RPC 2.0 over stdio (newline-delimited), operates only inside the themes
// repository and applies every valid change atomically. The extension watches
// the repository and pushes changes to the Vértice app immediately.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const readline = require("node:readline");
const repo = require("../repository");
const rules = require("../lib/rules");

const SERVER_NAME = "vertice-themes";
const SERVER_VERSION = "1.0.0";
const DEFAULT_PROTOCOL = "2024-11-05";

function parseArgs(argv) {
  const result = { repoDir: null, serverUrl: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--repo") result.repoDir = argv[++index] ?? null;
    else if (arg.startsWith("--repo=")) result.repoDir = arg.slice("--repo=".length);
    else if (arg === "--server") result.serverUrl = argv[++index] ?? null;
    else if (arg.startsWith("--server="))
      result.serverUrl = arg.slice("--server=".length);
  }
  return result;
}

const args = parseArgs(process.argv.slice(2));
const repoDir = args.repoDir
  ? repo.resolveRepoPath(args.repoDir)
  : path.join(process.cwd(), "VerticeThemes");

function markerPath() {
  return path.join(repoDir, ".vertice-editor", "mcp-apply.json");
}

function writeMarker(action, theme) {
  const marker = {
    action,
    themeId: theme ? theme.index.themeId : null,
    folder: theme ? theme.folder : null,
    revision: theme ? theme.index.revision : null,
    at: Date.now(),
  };
  repo.writeJsonAtomic(markerPath(), marker);
  return marker;
}

function bufferStatePath() {
  return path.join(repoDir, ".vertice-editor", "buffer-state.json");
}

function readBufferState() {
  const value = repo.readJson(bufferStatePath(), null);
  if (!value || typeof value !== "object") return { dirty: {} };
  const dirty =
    value.dirty && typeof value.dirty === "object" && !Array.isArray(value.dirty)
      ? value.dirty
      : {};
  return { ...value, dirty };
}

function isStylesDirty(theme) {
  const state = readBufferState();
  const rel = path
    .relative(repoDir, repo.stylesPath(theme.dir))
    .split(path.sep)
    .join("/");
  return Boolean(
    state.dirty[rel] ||
      state.dirty[`./${rel}`] ||
      state.dirty[theme.folder] ||
      state.dirty[repo.stylesPath(theme.dir)],
  );
}

function conflict(message, detail = {}) {
  const error = new Error(message);
  error.code = "conflict";
  error.detail = detail;
  return error;
}

function invalid(message, detail = {}) {
  const error = new Error(message);
  error.code = "invalid";
  error.detail = detail;
  return error;
}

function getTheme(themeId) {
  const id = String(themeId ?? "").trim();
  if (!id) throw invalid("Informe themeId.");
  const theme = repo.findTheme(repoDir, id);
  if (!theme) throw invalid(`Tema não encontrado no repositório: ${id}.`);
  return theme;
}

function checkRevision(index, expectedRevision) {
  if (expectedRevision === undefined || expectedRevision === null) return;
  const expected = Number(expectedRevision);
  if (!Number.isFinite(expected) || expected !== index.revision)
    throw conflict("Revisão desatualizada. Leia o tema novamente antes de salvar.", {
      expectedRevision,
      currentRevision: index.revision,
    });
}

function assertStylesClean(theme) {
  if (isStylesDirty(theme))
    throw conflict(
      "Conflito: styles.vertice-theme tem alterações não salvas no VS Code. Salve (Ctrl+S) ou descarte antes de alterar pelo MCP.",
      { themeId: theme.index.themeId, file: "styles.vertice-theme" },
    );
}

function defaultsFolder(themeId) {
  return path.join(
    repoDir,
    ".vertice-editor",
    "defaults",
    repo.defaultsFolderName(themeId),
  );
}

function findDefaultSound(themeId, slot) {
  const folder = defaultsFolder(themeId);
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const base = entry.name.slice(0, Math.max(0, entry.name.lastIndexOf(".")));
    if (base.toLowerCase() !== slot.toLowerCase()) continue;
    const mime = rules.AUDIO_MIME_BY_EXT[rules.extensionOf(entry.name)];
    if (!mime) continue;
    const file = path.join(folder, entry.name);
    try {
      return {
        bytes: fs.readFileSync(file),
        mime,
        name: entry.name,
      };
    } catch {
      /* try next */
    }
  }
  return null;
}

function uniqueImageName(themeDir, name, mime) {
  const base = rules.cleanName(name || "image", "image");
  const withExt = rules.IMAGE_MIME_BY_EXT[rules.extensionOf(base)]
    ? base
    : `${base}.${rules.imageExtFor(mime, base)}`;
  const dir = path.join(themeDir, "images");
  fs.mkdirSync(dir, { recursive: true });
  const ext = rules.extensionOf(withExt);
  const stem = ext ? withExt.slice(0, -(ext.length + 1)) : withExt;
  let candidate = withExt;
  let counter = 2;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = ext ? `${stem}-${counter}.${ext}` : `${stem}-${counter}`;
    counter += 1;
  }
  return candidate;
}

const tools = [
  {
    name: "vertice_list_themes",
    description:
      "Lista os temas do repositório local de temas do Vértice, com revisão, imagens e sons indexados.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "vertice_read_theme",
    description:
      "Lê um tema do repositório: index.json, CSS (styles.vertice-theme), imagens e sons.",
    inputSchema: {
      type: "object",
      properties: {
        themeId: { type: "string", description: "ID do tema (index.json)." },
      },
      required: ["themeId"],
      additionalProperties: false,
    },
  },
  {
    name: "vertice_validate_theme",
    description:
      "Valida CSS com as regras do editor avançado do Vértice (funções locais, @keyframes vt-theme-*, referências url([n]) e limites de imagens).",
    inputSchema: {
      type: "object",
      properties: {
        themeId: { type: "string" },
        css: { type: "string", description: "CSS a validar; omita para usar o arquivo do tema." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "vertice_update_css",
    description:
      "Valida e grava styles.vertice-theme de forma atômica; incrementa a revisão e aplica/salva imediatamente no Vértice.",
    inputSchema: {
      type: "object",
      properties: {
        themeId: { type: "string" },
        css: { type: "string" },
        expectedRevision: { type: "number" },
      },
      required: ["themeId", "css"],
      additionalProperties: false,
    },
  },
  {
    name: "vertice_add_image",
    description:
      "Adiciona uma imagem (PNG/JPEG/WebP/AVIF/GIF até 30 MB) em images/ e no index.json; retorna o índice para usar como url([n]).",
    inputSchema: {
      type: "object",
      properties: {
        themeId: { type: "string" },
        name: { type: "string", description: "Nome do arquivo, ex.: textura.png" },
        mime: { type: "string" },
        dataBase64: { type: "string", description: "Conteúdo da imagem em Base64." },
        expectedRevision: { type: "number" },
      },
      required: ["themeId", "name", "dataBase64"],
      additionalProperties: false,
    },
  },
  {
    name: "vertice_remove_image",
    description:
      "Remove uma imagem, reindexa as seguintes e reescreve url([n]) no CSS (referência removida vira none).",
    inputSchema: {
      type: "object",
      properties: {
        themeId: { type: "string" },
        index: { type: "number" },
        name: { type: "string" },
        file: { type: "string" },
        expectedRevision: { type: "number" },
      },
      required: ["themeId"],
      additionalProperties: false,
    },
  },
  {
    name: "vertice_set_sound",
    description:
      "Define um som personalizado para um slot (join, move, leave, micOn, micOff, deafenOn, deafenOff, screen, shake, notification). Formatos MP3/OGG/WAV/WebM/M4A até 2 MB.",
    inputSchema: {
      type: "object",
      properties: {
        themeId: { type: "string" },
        slot: { type: "string" },
        name: { type: "string" },
        mime: { type: "string" },
        dataBase64: { type: "string" },
        expectedRevision: { type: "number" },
      },
      required: ["themeId", "slot", "dataBase64"],
      additionalProperties: false,
    },
  },
  {
    name: "vertice_reset_sound",
    description:
      "Restaura o som padrão de um slot usando a cópia padrão do tema no repositório.",
    inputSchema: {
      type: "object",
      properties: {
        themeId: { type: "string" },
        slot: { type: "string" },
        expectedRevision: { type: "number" },
      },
      required: ["themeId", "slot"],
      additionalProperties: false,
    },
  },
  {
    name: "vertice_open_theme",
    description: "Abre/foca o tema no VS Code (arquivo de CSS e painel lateral).",
    inputSchema: {
      type: "object",
      properties: { themeId: { type: "string" } },
      required: ["themeId"],
      additionalProperties: false,
    },
  },
];

function jsonText(payload) {
  return JSON.stringify(payload, null, 2);
}

function okResult(payload) {
  return {
    content: [{ type: "text", text: jsonText(payload) }],
    structuredContent: payload,
  };
}

function errorResult(error) {
  const payload = {
    ok: false,
    code: error?.code || "error",
    error: error?.message || String(error),
    ...(error?.detail ?? {}),
  };
  return {
    isError: true,
    content: [{ type: "text", text: jsonText(payload) }],
    structuredContent: payload,
  };
}

async function callTool(name, input = {}) {
  switch (name) {
    case "vertice_list_themes": {
      const themes = repo.listThemes(repoDir).map((theme) => ({
        themeId: theme.index.themeId,
        name: theme.index.name,
        folder: theme.folder,
        motion: theme.index.motion,
        profile: theme.index.profile,
        colorway: theme.index.colorway,
        revision: theme.index.revision,
        images: theme.index.images.length,
        sounds: theme.index.sounds.length,
      }));
      return okResult({ ok: true, repo: repoDir, themes });
    }

    case "vertice_read_theme": {
      const theme = getTheme(input.themeId);
      const css = repo.readThemeCss(theme.dir);
      return okResult({
        ok: true,
        repo: repoDir,
        themeId: theme.index.themeId,
        folder: theme.folder,
        revision: theme.index.revision,
        index: theme.index,
        css,
        stylesFile: path.relative(repoDir, repo.stylesPath(theme.dir)).split(path.sep).join("/"),
        images: theme.index.images.map((item) => ({
          ...item,
          path: item.file,
        })),
        sounds: theme.index.sounds.map((item) => ({
          ...item,
          path: item.file,
        })),
      });
    }

    case "vertice_validate_theme": {
      const theme = input.themeId ? getTheme(input.themeId) : null;
      const css =
        input.css !== undefined ? String(input.css) : theme ? repo.readThemeCss(theme.dir) : "";
      const imageCount = theme ? theme.index.images.length : 0;
      const result = rules.validateAdvancedCss(css, imageCount);
      return okResult({
        ok: result.ok,
        diagnostics: result.diagnostics,
        images: imageCount,
      });
    }

    case "vertice_update_css": {
      const theme = getTheme(input.themeId);
      assertStylesClean(theme);
      const index = repo.readIndex(theme.dir);
      checkRevision(index, input.expectedRevision);
      const result = repo.writeThemeCss(theme.dir, input.css ?? "", index);
      if (!result.ok) {
        const error = invalid("CSS inválido.", { diagnostics: result.diagnostics });
        const payload = {
          ok: false,
          code: error.code,
          error: error.message,
          diagnostics: result.diagnostics,
          revision: index.revision,
        };
        return {
          isError: true,
          content: [{ type: "text", text: jsonText(payload) }],
          structuredContent: payload,
        };
      }
      const marker = writeMarker("update_css", {
        index: result.index,
        folder: theme.folder,
      });
      return okResult({
        ok: true,
        themeId: theme.index.themeId,
        revision: result.index.revision,
        marker,
      });
    }

    case "vertice_add_image": {
      const theme = getTheme(input.themeId);
      const index = repo.readIndex(theme.dir);
      checkRevision(index, input.expectedRevision);
      if (index.images.length >= 128) throw invalid("Limite de 128 imagens por tema.");
      const declared = rules.cleanName(input.name || "image", "image");
      const mime = rules.imageMimeFromName(declared, input.mime);
      if (!mime || !rules.IMAGE_MIME.has(mime))
        throw invalid("Tipo de imagem não suportado. Use PNG, JPEG, WebP, AVIF ou GIF.");
      const bytes = repo.decodeBase64(input.dataBase64);
      if (!bytes || !bytes.length) throw invalid("Imagem vazia ou Base64 inválido.");
      if (bytes.length > rules.imageLimit(mime))
        throw invalid("Imagem grande demais (máximo 30 MB).");
      const diskName = uniqueImageName(theme.dir, declared, mime);
      const relative = `images/${diskName}`;
      repo.writeFileAtomic(path.join(theme.dir, relative), bytes);
      const entry = {
        index: index.images.length,
        file: relative,
        assetId: randomUUID(),
        name: declared.slice(0, 160),
        mime,
        size: bytes.length,
      };
      index.images = [...index.images, entry].map((item, position) => ({
        ...item,
        index: position,
      }));
      repo.bumpRevision(index);
      repo.writeIndex(theme.dir, index);
      const marker = writeMarker("add_image", { index, folder: theme.folder });
      return okResult({
        ok: true,
        themeId: theme.index.themeId,
        revision: index.revision,
        image: { ...entry, path: relative },
        reference: `url([${entry.index}])`,
        marker,
      });
    }

    case "vertice_remove_image": {
      const theme = getTheme(input.themeId);
      assertStylesClean(theme);
      const index = repo.readIndex(theme.dir);
      checkRevision(index, input.expectedRevision);
      let target;
      if (Number.isInteger(input.index)) target = input.index;
      else if (input.file) target = input.file;
      else if (input.name) target = input.name;
      if (target === undefined)
        throw invalid("Informe index, file ou name da imagem a remover.");
      const result = repo.removeImage(theme.dir, index, target);
      if (result.errors?.some((item) => item.code === "not-found") || !result.removedFile)
        throw invalid("Imagem não encontrada.");
      const marker = writeMarker("remove_image", {
        index: result.index,
        folder: theme.folder,
      });
      return okResult({
        ok: true,
        themeId: theme.index.themeId,
        revision: result.index.revision,
        removed: result.removedFile,
        images: result.index.images,
        cssChanged: result.cssChanged,
        diagnostics: result.errors,
        marker,
      });
    }

    case "vertice_set_sound": {
      const theme = getTheme(input.themeId);
      const slot = String(input.slot ?? "");
      if (!rules.SOUND_SLOTS.includes(slot))
        throw invalid(`Slot de som desconhecido: ${slot}.`);
      const index = repo.readIndex(theme.dir);
      checkRevision(index, input.expectedRevision);
      const declared = rules.cleanName(input.name || `${slot}.mp3`, `${slot}.mp3`);
      const mime = rules.audioMimeFromName(declared, input.mime);
      if (!mime || !rules.AUDIO_MIME.has(mime))
        throw invalid("Formato de som não suportado. Use MP3, OGG, WAV, WebM ou M4A.");
      const bytes = repo.decodeBase64(input.dataBase64);
      if (!bytes || !bytes.length) throw invalid("Som vazio ou Base64 inválido.");
      if (bytes.length > rules.soundLimit())
        throw invalid("Som grande demais (máximo 2 MB).");
      const result = repo.setSoundFile(theme.dir, index, slot, {
        bytes,
        mime,
        name: declared,
        assetId: randomUUID(),
      });
      const marker = writeMarker("set_sound", {
        index: result.index,
        folder: theme.folder,
      });
      return okResult({
        ok: true,
        themeId: theme.index.themeId,
        revision: result.index.revision,
        sound: result.entry,
        marker,
      });
    }

    case "vertice_reset_sound": {
      const theme = getTheme(input.themeId);
      const slot = String(input.slot ?? "");
      if (!rules.SOUND_SLOTS.includes(slot))
        throw invalid(`Slot de som desconhecido: ${slot}.`);
      const index = repo.readIndex(theme.dir);
      checkRevision(index, input.expectedRevision);
      const fallback = findDefaultSound(theme.index.themeId, slot);
      if (!fallback)
        throw invalid(
          `Som padrão em cache não encontrado para ${slot}. Abra o tema pelo Vértice uma vez para atualizar os padrões.`,
        );
      const result = repo.resetSound(theme.dir, index, slot, fallback);
      const marker = writeMarker("reset_sound", {
        index: result.index,
        folder: theme.folder,
      });
      return okResult({
        ok: true,
        themeId: theme.index.themeId,
        revision: result.index.revision,
        sound: result.entry,
        marker,
      });
    }

    case "vertice_open_theme": {
      const theme = getTheme(input.themeId);
      const marker = writeMarker("open", theme);
      return okResult({
        ok: true,
        themeId: theme.index.themeId,
        folder: theme.folder,
        stylesFile: path.relative(repoDir, repo.stylesPath(theme.dir)).split(path.sep).join("/"),
        marker,
      });
    }

    default:
      throw invalid(`Ferramenta desconhecida: ${name}.`);
  }
}

function resourcesList() {
  const list = [
    {
      uri: "vertice://themes",
      name: "Temas do repositório Vértice",
      mimeType: "application/json",
    },
  ];
  for (const theme of repo.listThemes(repoDir)) {
    list.push({
      uri: `vertice://theme/${encodeURIComponent(theme.index.themeId)}/index`,
      name: `${theme.index.name} · index.json`,
      mimeType: "application/json",
    });
    list.push({
      uri: `vertice://theme/${encodeURIComponent(theme.index.themeId)}/styles`,
      name: `${theme.index.name} · styles.vertice-theme`,
      mimeType: "text/css",
    });
  }
  return list;
}

function readResource(uri) {
  const text = String(uri ?? "");
  if (text === "vertice://themes") {
    return {
      contents: [
        {
          uri: text,
          mimeType: "application/json",
          text: jsonText(
            repo.listThemes(repoDir).map((theme) => ({
              themeId: theme.index.themeId,
              name: theme.index.name,
              folder: theme.folder,
              revision: theme.index.revision,
            })),
          ),
        },
      ],
    };
  }
  const match = /^vertice:\/\/theme\/([^/]+)\/(index|styles)$/.exec(text);
  if (!match) throw invalid("Recurso não encontrado.");
  const theme = getTheme(decodeURIComponent(match[1]));
  if (match[2] === "index") {
    return {
      contents: [
        {
          uri: text,
          mimeType: "application/json",
          text: jsonText(theme.index),
        },
      ],
    };
  }
  return {
    contents: [
      {
        uri: text,
        mimeType: "text/css",
        text: repo.readThemeCss(theme.dir),
      },
    ],
  };
}

function handleRequest(message) {
  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  const respond = (payload) => {
    if (isNotification) return;
    process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, ...payload })}\n`);
  };

  if (method === "initialize") {
    const requested = String(params?.protocolVersion ?? "").trim();
    respond({
      result: {
        protocolVersion: requested || DEFAULT_PROTOCOL,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        instructions:
          "Repositório local de temas do Vértice. Alterações válidas são aplicadas e salvas imediatamente no Vértice. Verifique expectedRevision em escritas e use vertice_validate_theme antes de atualizar o CSS.",
      },
    });
    return;
  }
  if (method === "notifications/initialized" || method?.startsWith("notifications/"))
    return;
  if (method === "ping") {
    respond({ result: {} });
    return;
  }
  if (method === "tools/list") {
    respond({ result: { tools } });
    return;
  }
  if (method === "resources/list") {
    respond({ result: { resources: resourcesList() } });
    return;
  }
  if (method === "resources/read") {
    try {
      respond({ result: readResource(params?.uri) });
    } catch (error) {
      respond({
        error: { code: -32002, message: error?.message || String(error) },
      });
    }
    return;
  }
  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments ?? {};
    void Promise.resolve()
      .then(() => callTool(name, args))
      .then((result) => respond({ result }))
      .catch((error) => respond({ result: errorResult(error) }));
    return;
  }
  if (isNotification) return;
  respond({
    error: { code: -32601, message: `Método não suportado: ${method}` },
  });
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
  terminal: false,
});

let queue = Promise.resolve();
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  queue = queue.then(() => {
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        })}\n`,
      );
      return;
    }
    try {
      handleRequest(message);
    } catch (error) {
      if (message.id !== undefined && message.id !== null)
        process.stdout.write(
          `${JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            error: { code: -32603, message: error?.message || String(error) },
          })}\n`,
        );
    }
  });
});
rl.on("close", () => {
  void queue.finally(() => process.exit(0));
});
