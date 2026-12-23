"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

test("manifest declares the secondary sidebar webview panel and essential resources", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  assert.equal(manifest.name, "vertice-themes");
  assert.equal(manifest.publisher, "team-vertice");
  assert.ok(manifest.engines.vscode);
  assert.ok(fs.existsSync(path.join(root, manifest.main)));
  assert.ok(!manifest.dependencies || Object.keys(manifest.dependencies).length === 0);
  const container = manifest.contributes.viewsContainers.secondarySidebar[0];
  assert.equal(container.id, "verticeThemesSidebar");
  assert.ok(fs.existsSync(path.join(root, container.icon)));
  const view = manifest.contributes.views[container.id][0];
  assert.equal(view.type, "webview");
  assert.equal(view.id, "verticeThemes.panel");
  assert.equal(
    manifest.contributes.viewsContainers.secondarySidebar.length,
    1,
  );
  assert.equal(
    manifest.contributes.configuration.properties["vertice.themesRepoPath"]
      .default,
    "~/VerticeThemes",
  );
  assert.equal(
    manifest.contributes.configuration.properties["vertice.serverUrl"].default,
    "http://127.0.0.1:8096",
  );
  const commandDefs = manifest.contributes.commands;
  const commands = commandDefs.map((item) => item.command);
  const openPanel = commandDefs.find(
    (item) => item.command === "verticeThemes.openPanel",
  );
  assert.ok(openPanel.icon?.light && openPanel.icon?.dark);
  assert.notEqual(openPanel.icon.light, openPanel.icon.dark);
  for (const file of [openPanel.icon.light, openPanel.icon.dark])
    assert.ok(fs.existsSync(path.join(root, file)));
  assert.ok(
    manifest.contributes.menus["editor/title"].some(
      (item) => item.command === "verticeThemes.openPanel",
    ),
  );
  assert.ok(
    commandDefs.some(
      (item) => item.command === "verticeThemes.openThemesFolder",
    ),
  );
  const openThemesMenuItem = manifest.contributes.menus["editor/title"].find(
    (item) => item.command === "verticeThemes.openThemesFolder",
  );
  assert.equal(openThemesMenuItem.when, "!vertice.themesWorkspace");
  for (const command of [
    "verticeThemes.new",
    "verticeThemes.predefined",
    "verticeThemes.duplicate",
    "verticeThemes.refresh",
    "verticeThemes.extractBase64Images",
  ])
    assert.ok(commands.includes(command), `missing ${command}`);
  assert.ok(
    manifest.contributes.mcpServerDefinitionProviders.some(
      (item) => item.id === "vertice-themes.mcp",
    ),
  );
  assert.ok(fs.existsSync(path.join(root, "mcp", "server.js")));
  assert.ok(fs.existsSync(path.join(root, "completion.js")));
  const reference = JSON.parse(
    fs.readFileSync(path.join(root, "lib", "css-reference.json"), "utf8"),
  );
  assert.ok(reference.classes.includes("sidebar"));
  assert.ok(reference.classes.includes("room-glyph"));
  assert.ok(reference.variables.some((item) => item.name === "--lime"));
  assert.ok(reference.variables.some((item) => item.name === "--theme-bg-image"));
  assert.ok(fs.existsSync(path.join(root, "webview", "panel.js")));
  assert.ok(fs.existsSync(path.join(root, "webview", "panel.css")));
  assert.match(
    fs.readFileSync(path.join(root, "webview", "panel.js"), "utf8"),
    /btn-extract-base64/,
  );
});

test("predefined catalog contains only internal app presets and variants", () => {
  const source = fs.readFileSync(path.join(root, "extension.js"), "utf8");
  for (const id of [
    "preset-vertice",
    "preset-nuuvia",
    "preset-aurora",
    "preset-midnight",
    "preset-nebula",
    "preset-aero7",
    "preset-aero7--pink",
    "preset-aero7--white",
    "preset-aero7--graphite",
    "preset-vista",
    "preset-retro95",
    "preset-retro95--pink",
    "preset-retro95--white",
    "preset-retro95--graphite",
    "preset-xp",
    "preset-xp--metal",
    "preset-xp--black",
    "preset-aeroglass",
    "preset-aeroglass--pink",
    "preset-aeroglass--white",
    "preset-aeroglass--graphite",
    "preset-snow",
    "preset-mac-classic",
  ])
    assert.ok(source.includes(`id: "${id}"`), `missing preset ${id}`);
  assert.doesNotMatch(source, /fetchOfficialCatalog|officialThemes|api\/themes\/official/);
});
