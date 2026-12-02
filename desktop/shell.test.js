import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, it } from "node:test";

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

  it("opens an edit/remove menu on right-click", () => {
    assert.match(page, /id="server-menu"/);
    assert.match(page, /id="server-menu-edit"/);
    assert.match(page, /id="server-menu-remove"/);
    assert.match(page, /openServerMenu/);
    assert.match(page, /closeServerMenu/);
    assert.match(page, /addEventListener\("contextmenu"/);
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
    assert.match(page, /api\.updateServer/);
    assert.match(page, /api\.selectServer/);
    assert.match(page, /api\.removeServer/);
  });

  it("has valid inline JavaScript", () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(page)?.[1];
    assert.ok(script, "shell has an inline script");
    assert.doesNotThrow(() => new vm.Script(script));
  });
});
