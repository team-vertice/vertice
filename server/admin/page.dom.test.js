import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM, VirtualConsole } from "jsdom";
import { PAGE } from "./page.js";

// Executes the real inline script in a DOM. The regex-only test cannot catch
// an onclick attached to an id that the translation renamed.
test("the admin page script initialises and switches every tab", async () => {
  const errors = [];
  const console = new VirtualConsole();
  console.on("jsdomError", (error) => errors.push(error));
  const dom = new JSDOM(PAGE, {
    runScripts: "dangerously",
    url: "http://127.0.0.1:8912/",
    pretendToBeVisual: true,
    virtualConsole: console,
    beforeParse(window) {
      window.fetch = async (url) => ({
        ok: true,
        status: 200,
        json: async () => {
          const path = String(url);
          if (path.includes("/api/logs")) return { eventos: [] };
          if (path.includes("/api/server"))
            return {
              versao: "2.10.1",
              iniciadoEm: 1,
              salasAtivas: 0,
              atualizacao: { habilitada: false },
            };
          if (path.includes("/api/themes")) return { themes: [], packs: [] };
          if (path.includes("/api/usuarios")) return { usuarios: [] };
          if (path.includes("/api/bots")) return { bots: [], salas: [] };
          if (path.includes("/api/banidos")) return { banidos: [] };
          return {};
        },
        text: async () => "",
      });
      window.EventSource = class {
        addEventListener() {}
        close() {}
      };
      window.confirm = () => false;
      window.alert = () => {};
      window.URL.createObjectURL = () => "blob:test";
      window.URL.revokeObjectURL = () => {};
      window.onerror = (...args) => errors.push(args.join(" "));
    },
  });

  await new Promise((resolve) => setTimeout(resolve, 100));

  const tabs = [
    ["tab-logs", "logs-tab"],
    ["tab-users", "users-tab"],
    ["tab-bots", "bots-tab"],
    ["tab-themes", "themes-tab"],
    ["tab-network", "network-tab"],
    ["tab-server", "server-tab"],
  ];
  for (const [tab, section] of tabs) {
    dom.window.document.getElementById(tab).click();
    assert.equal(dom.window.document.getElementById(section).hidden, false, tab);
  }
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(
    dom.window.document.getElementById("server-update").disabled,
    true,
    "without a configured updater the button stays disabled",
  );
  assert.equal(
    dom.window.document.getElementById("server-update-available").hidden,
    true,
    "without a configured updater there is no availability badge",
  );

  dom.window.document.getElementById("theme-new").click();
  assert.equal(
    dom.window.document.getElementById("theme-editor-background").hidden,
    false,
  );
  dom.window.document.getElementById("theme-editor-close").click();

  assert.equal(errors.length, 0, errors.map(String).join("\n"));
  dom.window.close();
});
