import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const page = readFileSync(join(root, "client", "public", "shell.html"), "utf8");

describe("persistent shell page", () => {
  it("has the Local item, the add button and the server list", () => {
    assert.match(page, /id="local-server"/);
    assert.match(page, /local-computer/);
    assert.match(page, /Seu vértice/);
    assert.match(page, /class="brand-logo"/);
    assert.match(page, /voice-badge/);
    assert.match(page, /id="add-server"/);
    assert.match(page, /id="server-list"/);
    assert.match(page, /id="add-dialog"/);
  });

  it("detects a VPN link and shows the optional password field", () => {
    assert.match(page, /id="add-vpn-password-field"/);
    assert.match(page, /id="add-vpn-password"/);
    assert.match(page, /nuuvia\.vpn/);
    assert.match(page, /vpnPassword/);
    assert.match(page, /updateAddMode/);
  });

  it("has the newspaper button left of reload that opens the release notes", () => {
    const newsAt = page.indexOf('id="whats-new"');
    const reloadAt = page.indexOf('id="reload"');
    assert.ok(newsAt > 0 && reloadAt > newsAt);
    assert.match(page, /api\.whatsNew/);
  });

  it("asks the main process for the native edit/remove menu on right-click", () => {
    assert.match(page, /addEventListener\("contextmenu"/);
    assert.match(page, /api\.serverMenu/);
    assert.match(page, /openServerMenu/);
    assert.doesNotMatch(page, /id="server-menu"/);
  });

  it("loads the name and image the server provides", () => {
    assert.match(page, /\/server-info/);
    assert.match(page, /visibleServerName/);
    assert.match(page, /className = "server-icon"/);
    assert.match(page, /new URL\(info\.icon, url\)/);
  });

  it("talks to the shell preload instead of the content bridge", () => {
    assert.match(page, /window\.verticeShell/);
    assert.match(page, /api\.addServer/);
    assert.match(page, /api\.serverMenu/);
    assert.match(page, /api\.updateServer/);
    assert.match(page, /api\.selectServer/);
    assert.match(page, /api\.removeServer/);
  });

  it("shows the optional VPN password field only for .nuuvia.vpn addresses", async () => {
    const noop = () => {};
    const dom = new JSDOM(page, {
      runScripts: "dangerously",
      url: "http://shell.local/",
      beforeParse(window) {
        const state = {
          servers: [],
          selected: null,
          badges: {},
          themes: {},
          voices: {},
        };
        window.verticeShell = {
          language: "pt",
          version: "1.0.0",
          servers: async () => state,
          addServer: async () => ({ state }),
          updateServer: async () => ({ state }),
          selectServer: async () => ({ state }),
          removeServer: async () => ({ state }),
          serverMenu: async () => null,
          dialog: async () => ({}),
          retry: async () => ({}),
          reload: noop,
          minimize: noop,
          maximize: noop,
          close: noop,
          isMaximized: async () => false,
          onState: noop,
          onContent: noop,
          onTheme: noop,
          onMaximized: noop,
          onLanguage: noop,
        };
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const doc = dom.window.document;
    doc.getElementById("add-server").click();
    const input = doc.getElementById("add-url");
    const field = doc.getElementById("add-vpn-password-field");
    input.value = "a1b2c3d4e5f60708-41237.nuuvia.vpn";
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    assert.equal(field.hidden, false);
    input.value = "https://vertice.example.com";
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    assert.equal(field.hidden, true);
    dom.window.close();
  });

  it("has valid inline JavaScript", () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(page)?.[1];
    assert.ok(script, "shell has an inline script");
    assert.doesNotThrow(() => new vm.Script(script));
  });

  it("builds the client before packaging the Windows installer", () => {
    const manifest = JSON.parse(
      readFileSync(join(root, "package.json"), "utf8"),
    );
    assert.match(manifest.scripts["build:windows"], /build:client/);
    const buildScript = readFileSync(
      join(root, "scripts", "build-windows.mjs"),
      "utf8",
    );
    assert.match(buildScript, /"client",\s*"dist",\s*required/);
    assert.match(buildScript, /shell\.html/);
  });
});
