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
          if (path.includes("/api/instaladores")) return { instaladores: [] };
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
    ["tab-installers", "installers-tab"],
    ["tab-users", "users-tab"],
    ["tab-bots", "bots-tab"],
    ["tab-themes", "themes-tab"],
    ["tab-network", "network-tab"],
  ];
  for (const [tab, section] of tabs) {
    dom.window.document.getElementById(tab).click();
    assert.equal(dom.window.document.getElementById(section).hidden, false, tab);
  }

  dom.window.document.getElementById("theme-new").click();
  assert.equal(
    dom.window.document.getElementById("theme-editor-background").hidden,
    false,
  );
  dom.window.document.getElementById("theme-editor-close").click();

  const fileInput = dom.window.document.getElementById("f-file");
  const file = new dom.window.File(["smoke"], "smoke.deb", {
    type: "application/octet-stream",
  });
  Object.defineProperty(fileInput, "files", {
    configurable: true,
    value: [file],
  });
  fileInput.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(
    dom.window.document.querySelectorAll("#queue .queue-item").length,
    1,
  );

  assert.equal(errors.length, 0, errors.map(String).join("\n"));
  dom.window.close();
});
