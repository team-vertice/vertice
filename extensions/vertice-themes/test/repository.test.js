"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const repo = require("../repository");
const rules = require("../lib/rules");

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const MP3 = Buffer.from([0x49, 0x44, 0x33, 1, 2, 3, 4]);

function tempRepo() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "vertice-themes-repo-"));
}

function defaultSounds() {
  return rules.SOUND_SLOTS.map((slot) => ({
    slot,
    kind: "default",
    name: `${slot}.mp3`,
    mime: "audio/mpeg",
    size: MP3.length,
    dataBase64: MP3.toString("base64"),
  }));
}

function snapshot(overrides = {}) {
  return {
    themeId: "theme-test-12345678",
    name: "Meu Tema",
    motion: "fade",
    revision: 1,
    css: ".sidebar { background-image: url([0]); }\n.app-shell { --x: 1; }",
    images: [
      {
        index: 0,
        assetId: "image-asset-1",
        name: "fundo.png",
        mime: "image/png",
        size: PNG.length,
        dataBase64: PNG.toString("base64"),
      },
    ],
    sounds: defaultSounds(),
    soundDefaults: defaultSounds(),
    ...overrides,
  };
}

test("ensureRepo creates settings association and mcp config without losing settings", () => {
  const dir = tempRepo();
  try {
    fs.mkdirSync(path.join(dir, ".vscode"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, ".vscode", "settings.json"),
      JSON.stringify({ "editor.tabSize": 2, "files.associations": { "*.foo": "json" } }),
    );
    const mcpScript = path.resolve(__dirname, "..", "mcp", "server.js");
    repo.ensureRepo(dir, { mcpScriptPath: mcpScript });
    const settings = JSON.parse(
      fs.readFileSync(path.join(dir, ".vscode", "settings.json"), "utf8"),
    );
    assert.equal(settings["editor.tabSize"], 2);
    assert.equal(settings["files.associations"]["*.foo"], "json");
    assert.equal(settings["files.associations"]["*.vertice-theme"], "css");
    const mcp = JSON.parse(
      fs.readFileSync(path.join(dir, ".vscode", "mcp.json"), "utf8"),
    );
    assert.equal(mcp.servers["vertice-themes"].type, "stdio");
    assert.deepEqual(mcp.servers["vertice-themes"].args, [
      mcpScript,
      "--repo",
      path.resolve(dir),
    ]);
    assert.ok(fs.existsSync(path.join(dir, ".vertice-editor", "defaults")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("createThemeFolder writes folder, files and sequential index", () => {
  const dir = tempRepo();
  try {
    repo.ensureRepo(dir);
    const result = repo.createThemeFolder(dir, snapshot());
    assert.equal(result.created, true);
    assert.match(path.basename(result.dir), /^meu-tema-[a-z0-9]+$/);
    assert.equal(
      fs.readFileSync(path.join(result.dir, "styles.vertice-theme"), "utf8"),
      snapshot().css,
    );
    assert.ok(fs.existsSync(path.join(result.dir, "images", "fundo.png")));
    assert.equal(result.index.images[0].file, "images/fundo.png");
    assert.equal(result.index.images[0].assetId, "image-asset-1");
    assert.equal(result.index.sounds.length, 10);
    assert.equal(result.index.sounds[0].file, "sounds/join.mp3");
    assert.equal(result.index.sounds[0].kind, "default");
    assert.ok(fs.existsSync(path.join(result.dir, "sounds", "join.mp3")));
    const found = repo.findTheme(dir, "theme-test-12345678");
    assert.ok(found);
    assert.equal(found.index.name, "Meu Tema");
    assert.equal(repo.listThemes(dir).length, 1);
    // Existing theme is reused instead of creating a second folder.
    const again = repo.createThemeFolder(dir, snapshot());
    assert.equal(again.created, false);
    assert.equal(again.dir, result.dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("reconcileImages appends new files, validates types and sizes", () => {
  const dir = tempRepo();
  try {
    repo.ensureRepo(dir);
    const { dir: themeDir, index } = repo.createThemeFolder(dir, snapshot());
    fs.writeFileSync(path.join(themeDir, "images", "zebra.webp"), Buffer.from("webp"));
    fs.writeFileSync(path.join(themeDir, "images", "ignored.svg"), Buffer.from("<svg/>"));
    fs.writeFileSync(path.join(themeDir, ".hidden.png"), Buffer.from("hidden"));
    const result = repo.reconcileImages(themeDir, index);
    assert.equal(result.changed, true);
    assert.equal(result.images.length, 2);
    assert.equal(result.images[1].file, "images/zebra.webp");
    assert.equal(result.images[1].mime, "image/webp");
    assert.equal(result.images[1].index, 1);
    assert.ok(result.errors.some((error) => error.code === "invalid-image"));
    assert.equal(result.index.revision, index.revision + 1);
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(themeDir, "index.json"), "utf8")).images.length,
      2,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("reconcileImages reindexes and rewrites CSS when an image is removed", () => {
  const dir = tempRepo();
  try {
    repo.ensureRepo(dir);
    const initial = snapshot({
      themeId: "theme-removal",
      css: ".a { background: url([0]); } .b { background-image: url([1]); } .c { background: url([2]); }",
      images: [0, 1, 2].map((index) => ({
        index,
        assetId: `image-${index}`,
        name: `img-${index}.png`,
        mime: "image/png",
        size: PNG.length,
        dataBase64: PNG.toString("base64"),
      })),
    });
    const { dir: themeDir, index } = repo.createThemeFolder(dir, initial);
    fs.rmSync(path.join(themeDir, "images", "img-1.png"));
    const result = repo.reconcileImages(themeDir, index);
    assert.equal(result.images.length, 2);
    assert.deepEqual(
      result.images.map((item) => [item.index, item.file, item.assetId]),
      [
        [0, "images/img-0.png", "image-0"],
        [1, "images/img-2.png", "image-2"],
      ],
    );
    assert.equal(result.cssChanged, true);
    assert.equal(
      result.css,
      ".a { background: url([0]); } .b { background-image: none; } .c { background: url([1]); }",
    );
    assert.equal(
      fs.readFileSync(path.join(themeDir, "styles.vertice-theme"), "utf8"),
      result.css,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("renameImage preserves index and assetId", () => {
  const dir = tempRepo();
  try {
    repo.ensureRepo(dir);
    const { dir: themeDir, index } = repo.createThemeFolder(dir, snapshot());
    const oldFile = path.join(themeDir, "images", "fundo.png");
    const newFile = path.join(themeDir, "images", "parede.webp");
    fs.renameSync(oldFile, newFile);
    const result = repo.renameImage(themeDir, index, "images/fundo.png", "images/parede.webp");
    assert.equal(result.changed, true);
    assert.equal(result.entry.index, 0);
    assert.equal(result.entry.assetId, "image-asset-1");
    assert.equal(result.entry.name, "parede.webp");
    assert.equal(result.entry.file, "images/parede.webp");
    assert.equal(result.entry.mime, "image/webp");
    const reindex = repo.reconcileImages(themeDir, result.index);
    assert.equal(reindex.changed, false);
    assert.equal(reindex.images.length, 1);
    assert.equal(reindex.images[0].assetId, "image-asset-1");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("reconcileSounds marks replaced files custom, restores defaults and reports duplicate slots", () => {
  const dir = tempRepo();
  try {
    repo.ensureRepo(dir);
    const defaults = Object.fromEntries(
      defaultSounds().map((sound) => [sound.slot, sound]),
    );
    const { dir: themeDir, index } = repo.createThemeFolder(dir, snapshot());
    // Replace join.mp3 by join.ogg.
    fs.rmSync(path.join(themeDir, "sounds", "join.mp3"));
    fs.writeFileSync(path.join(themeDir, "sounds", "join.ogg"), Buffer.from("ogg-bytes"));
    // Delete leave.mp3: should restore default.
    fs.rmSync(path.join(themeDir, "sounds", "leave.mp3"));
    // Duplicate slot shake: two valid files -> error and previous entry preserved.
    fs.writeFileSync(path.join(themeDir, "sounds", "shake.wav"), Buffer.from("wav"));
    fs.writeFileSync(path.join(themeDir, "sounds", "shake.ogg"), Buffer.from("ogg"));
    // Oversized and invalid name.
    fs.writeFileSync(
      path.join(themeDir, "sounds", "move.mp3"),
      Buffer.alloc(rules.MAX_SOUND_BYTES + 1),
    );
    fs.writeFileSync(path.join(themeDir, "sounds", "other.mp3"), Buffer.from("x"));
    const result = repo.reconcileSounds(themeDir, index, { defaults });
    const bySlot = Object.fromEntries(result.sounds.map((item) => [item.slot, item]));
    assert.equal(bySlot.join.kind, "custom");
    assert.equal(bySlot.join.file, "sounds/join.ogg");
    assert.ok(bySlot.join.assetId);
    assert.equal(bySlot.leave.kind, "default");
    assert.equal(bySlot.leave.file, "sounds/leave.mp3");
    assert.ok(fs.existsSync(path.join(themeDir, "sounds", "leave.mp3")));
    assert.equal(bySlot.shake.file, "sounds/shake.mp3");
    assert.ok(result.errors.some((error) => error.code === "duplicate-slot" && error.slot === "shake"));
    assert.ok(result.errors.some((error) => error.code === "too-large" && error.slot === "move"));
    assert.ok(result.errors.some((error) => error.code === "invalid-sound"));
    assert.equal(bySlot.move.kind, "default");
    assert.equal(result.index.sounds.length, 10);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("setSoundFile and resetSound keep one file per slot", () => {
  const dir = tempRepo();
  try {
    repo.ensureRepo(dir);
    const { dir: themeDir, index } = repo.createThemeFolder(dir, snapshot());
    const changed = repo.setSoundFile(themeDir, index, "join", {
      bytes: Buffer.from("new-wav"),
      mime: "audio/wav",
      name: "novo.wav",
      assetId: "sound-asset-1",
    });
    assert.equal(changed.entry.kind, "custom");
    assert.equal(changed.entry.file, "sounds/join.wav");
    assert.equal(changed.entry.assetId, "sound-asset-1");
    assert.ok(!fs.existsSync(path.join(themeDir, "sounds", "join.mp3")));
    const reset = repo.resetSound(themeDir, changed.index, "join", {
      bytes: MP3,
      mime: "audio/mpeg",
      name: "join.mp3",
    });
    assert.equal(reset.entry.kind, "default");
    assert.equal(reset.entry.file, "sounds/join.mp3");
    assert.equal(reset.entry.assetId, undefined);
    assert.ok(!fs.existsSync(path.join(themeDir, "sounds", "join.wav")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("validateAdvancedCss mirrors app rules and reference limits", () => {
  assert.equal(rules.validateAdvancedCss(".sidebar { color: red; }", 0).ok, true);
  assert.equal(rules.validateAdvancedCss(".a { background: url([0]); }", 1).ok, true);
  assert.equal(rules.validateAdvancedCss(".a { background: url([1]); }", 1).ok, false);
  assert.equal(rules.validateAdvancedCss(".a { color: red !important; }", 0).ok, false);
  assert.equal(rules.validateAdvancedCss(".a { background: url(https://x.test/a.png); }", 0).ok, false);
  assert.equal(
    rules.validateAdvancedCss("@keyframes vt-theme-pulse { from { opacity: 0 } }", 0).ok,
    true,
  );
  assert.equal(rules.validateAdvancedCss("@keyframes other { from { opacity: 0 } }", 0).ok, false);
  assert.equal(rules.validateAdvancedCss("@import url(x.css);", 0).ok, false);
  assert.equal(rules.validateAdvancedCss(".a { width: 10px; }", 0).ok, true);
  assert.equal(rules.validateAdvancedCss(".a { color: var(--lime); }", 0).ok, true);
  assert.equal(
    rules.validateAdvancedCss(".a { background: var(#ff0000, transparent); }", 0).ok,
    false,
  );
  assert.equal(rules.validateAdvancedCss(".a { color: var(); }", 0).ok, false);
  assert.equal(
    rules.validateAdvancedCss("@media (max-width: 600px) { .a { color: red; } }", 0).ok,
    true,
  );
  assert.equal(
    rules.validateAdvancedCss(
      "@keyframes vt-theme-x { 0%, 100% { opacity: 0; } }",
      0,
    ).ok,
    true,
  );
  assert.equal(
    rules.validateAdvancedCss('.a { content: "/* oi */"; color: red; }', 0).ok,
    true,
  );
});

test("validateAdvancedCss reports structural CSS errors with line and column", () => {
  const missingBrace = rules.validateAdvancedCss(".a { color: red;", 0);
  assert.equal(missingBrace.ok, false);
  assert.equal(missingBrace.diagnostics[0].code, "syntax");
  assert.match(missingBrace.diagnostics[0].message, /Bloco CSS não fechado/);
  assert.equal(missingBrace.diagnostics[0].line, 1);
  assert.equal(missingBrace.diagnostics[0].column, 4);

  const missingColon = rules.validateAdvancedCss(".a {\n  color red;\n}", 0);
  assert.equal(missingColon.ok, false);
  assert.equal(missingColon.diagnostics[0].code, "declaration");
  assert.match(missingColon.diagnostics[0].message, /falta ":"/);
  assert.equal(missingColon.diagnostics[0].line, 2);
  assert.equal(missingColon.diagnostics[0].column, 3);

  const missingSemicolon = rules.validateAdvancedCss(
    ".a {\n  color: red\n  background: blue;\n}",
    0,
  );
  assert.equal(missingSemicolon.ok, false);
  assert.match(missingSemicolon.diagnostics[0].message, /falta um ;/);

  for (const css of [
    ".a { : red; }",
    ".a { background: rgb(1, 2; }",
    ".a { font-family: Arial,, sans-serif; }",
    ".a { color: #12345; }",
    ".a { color: red; /* comentário aberto",
    '.a { content: "texto aberto; }',
    "@media { .a { color: red; } }",
    "@media screen;",
    ".a, { color: red; }",
    "{ color: red; }",
    ".a { .b { color: red; } }",
    ".a { color: red; } }",
    ".a color: red;",
  ]) {
    const result = rules.validateAdvancedCss(css, 0);
    assert.equal(result.ok, false, `expected invalid CSS: ${css}`);
    assert.ok(result.diagnostics.length > 0);
  }

  const emptyValue = rules.validateAdvancedCss(".a { color: ; }", 0);
  assert.equal(emptyValue.ok, true);
  assert.equal(emptyValue.diagnostics.length, 1);
  assert.equal(emptyValue.diagnostics[0].code, "empty-value");
  assert.equal(emptyValue.diagnostics[0].severity, "warning");
  assert.equal(
    rules.validateAdvancedCss(".a { --x: ; color: red; }", 0).ok,
    true,
  );
});

test("extractInlineImages saves Base64 images and rewrites CSS to url([n])", () => {
  const dir = tempRepo();
  try {
    repo.ensureRepo(dir);
    const png64 = PNG.toString("base64");
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    const jpg64 = jpg.toString("base64");
    const initial = snapshot({
      themeId: "theme-inline",
      css:
        `.x { background: url([0]); } ` +
        `.a { background: url("data:image/png;base64,${png64}"); } ` +
        `.b { background: url(data:image/jpg;base64,${jpg64}); } ` +
        `.c { background: url('data:image/png;base64,${png64}'); }`,
    });
    const { dir: themeDir, index } = repo.createThemeFolder(dir, initial);
    const result = repo.extractInlineImages(themeDir, index, initial.css);
    assert.equal(result.ok, true);
    assert.equal(result.changed, true);
    assert.equal(result.extracted, 2);
    assert.equal(result.replaced, 3);
    assert.deepEqual(
      result.entries.map((entry) => [entry.index, entry.file, entry.mime]),
      [
        [1, "images/inline-1.png", "image/png"],
        [2, "images/inline-2.jpg", "image/jpeg"],
      ],
    );
    assert.equal(
      result.css,
      `.x { background: url([0]); } ` +
        `.a { background: url([1]); } ` +
        `.b { background: url([2]); } ` +
        `.c { background: url([1]); }`,
    );
    assert.ok(fs.existsSync(path.join(themeDir, "images", "inline-1.png")));
    assert.ok(fs.existsSync(path.join(themeDir, "images", "inline-2.jpg")));
    assert.equal(
      fs.readFileSync(path.join(themeDir, "images", "inline-2.jpg")).toString("base64"),
      jpg64,
    );
    const saved = repo.readIndex(themeDir);
    assert.equal(saved.images.length, 3);
    assert.equal(saved.revision, index.revision + 1);
    assert.equal(rules.validateAdvancedCss(result.css, saved.images.length).ok, true);

    const none = repo.extractInlineImages(themeDir, result.index, result.css);
    assert.equal(none.ok, true);
    assert.equal(none.changed, false);

    const invalid = repo.extractInlineImages(
      themeDir,
      result.index,
      '.x { background: url("data:image/png;base64,AAAAA"); }',
    );
    assert.equal(invalid.ok, false);
    assert.equal(invalid.changed, false);
    assert.equal(invalid.errors[0].code, "invalid-image");
    assert.equal(repo.readIndex(themeDir).images.length, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("resolveRepoPath expands tilde", () => {
  assert.equal(repo.resolveRepoPath("~/Temas", "/home/user"), "/home/user/Temas");
  assert.equal(repo.resolveRepoPath("", "/home/user"), "/home/user/VerticeThemes");
});
