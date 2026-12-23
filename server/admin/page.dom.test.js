import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM, VirtualConsole } from "jsdom";
import { PAGE } from "./page.js";

// Executes the real inline script in a DOM. The regex-only test cannot catch
// an onclick attached to an id that the translation renamed.
test("the admin page script initialises and switches every tab", async () => {
  const errors = [];
  const requests = [];
  const advancedTheme = {
    id: "advanced-theme",
    name: "Avançado",
    forced: false,
    disabled: false,
    assets: {},
    theme: {
      background: { kind: "solid", color: "#101312" },
      overlay: 0,
      blur: 0,
      fit: "cover",
      position: "center",
      palette: {},
      advanced: {
        css: ".sidebar { color: red; }",
        motion: "glide",
        profile: "retro95",
        colorway: "graphite",
      },
    },
  };
  const console = new VirtualConsole();
  console.on("jsdomError", (error) => errors.push(error));
  const dom = new JSDOM(PAGE, {
    runScripts: "dangerously",
    url: "http://127.0.0.1:8912/",
    pretendToBeVisual: true,
    virtualConsole: console,
    beforeParse(window) {
      window.fetch = async (url, options = {}) => {
        let body = null;
        if (typeof options.body === "string") {
          try { body = JSON.parse(options.body); } catch { body = options.body; }
        }
        requests.push([String(url), options.method || "GET", body]);
        return {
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
            if (path.includes("/api/themes"))
              return { themes: [advancedTheme], packs: [] };
            if (path === "/api/usuarios/u1" && options.method === "PATCH")
              return { usuario: { id: "u1" } };
            if (path.includes("/api/usuarios"))
              return {
                usuarios: [
                  {
                    id: "u1",
                    usuario: "ana",
                    exibicao: "Ana",
                    email: "ana@exemplo.com",
                    dono: false,
                    cargo: { nome: "Membro" },
                    comSenha: true,
                    online: true,
                    criadaEm: 1766000000000,
                  },
                ],
              };
            if (path === "/api/bots" && options.method === "PATCH")
              return { bot: { id: "b1" } };
            if (path.includes("/api/bots"))
              return {
                bots: [
                  {
                    id: "b1",
                    nome: "Música",
                    exibicao: "Música",
                    usuario: "musica",
                    avatar: null,
                    intents: ["MESSAGES", "ROOMS"],
                    canaisTexto: [{ code: "PATIO", escutar: true, falar: true, prefix: null }],
                    canaisVoz: [],
                    prefix: "!",
                    webhook: false,
                    ultimoUsoEm: null,
                    desativadoEm: null,
                  },
                ],
                salas: [{ code: "PATIO", name: "Pátio", tipo: "texto" }],
              };
            if (path.includes("/api/banidos")) return { banidos: [] };
            return {};
          },
          text: async () => "",
        };
      };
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

  const themeEditButton = dom.window.document.querySelector(
    "#themes-list td:last-child button.action",
  );
  assert.ok(themeEditButton, "theme row has an edit button");
  themeEditButton.click();
  assert.equal(
    dom.window.document.getElementById("theme-editor-background").hidden,
    false,
  );
  assert.equal(
    dom.window.document.getElementById("te-advanced-css").value,
    ".sidebar { color: red; }",
  );
  assert.equal(
    dom.window.document.getElementById("te-advanced-motion").value,
    "glide",
  );
  assert.equal(
    dom.window.document.getElementById("te-advanced-profile").value,
    "retro95",
  );
  assert.equal(
    dom.window.document.getElementById("te-advanced-colorway").value,
    "graphite",
  );
  assert.equal(
    dom.window.document.getElementById("te-tab-advanced").getAttribute("aria-selected"),
    "true",
    "editing an advanced theme opens the advanced tab",
  );
  assert.equal(
    dom.window.document.getElementById("te-panel-advanced").hidden,
    false,
  );
  assert.equal(dom.window.document.getElementById("te-panel-simple").hidden, true);
  dom.window.document.getElementById("te-tab-simple").click();
  assert.equal(
    dom.window.document.getElementById("te-tab-simple").getAttribute("aria-selected"),
    "true",
  );
  assert.equal(dom.window.document.getElementById("te-panel-simple").hidden, false);
  assert.equal(dom.window.document.getElementById("te-panel-advanced").hidden, true);
  dom.window.document.getElementById("te-tab-advanced").click();
  assert.equal(
    dom.window.document.getElementById("te-tab-advanced").getAttribute("aria-selected"),
    "true",
  );
  assert.equal(dom.window.document.getElementById("te-panel-advanced").hidden, false);
  dom.window.document.getElementById("theme-editor-close").click();

  dom.window.document.getElementById("theme-new").click();
  assert.equal(
    dom.window.document.getElementById("theme-editor-background").hidden,
    false,
  );
  assert.equal(
    dom.window.document.getElementById("te-tab-simple").getAttribute("aria-selected"),
    "true",
    "a new theme starts on the simple tab",
  );
  assert.equal(dom.window.document.getElementById("te-panel-simple").hidden, false);
  assert.equal(dom.window.document.getElementById("te-panel-advanced").hidden, true);
  dom.window.document.getElementById("te-name").value = "Avançado";
  dom.window.document.getElementById("te-tab-advanced").click();
  assert.equal(dom.window.document.getElementById("te-panel-advanced").hidden, false);
  dom.window.document.getElementById("te-advanced-css").value =
    ".sidebar { color: #ff0000; }";
  dom.window.document.getElementById("te-advanced-motion").value = "lift";
  dom.window.document.getElementById("te-advanced-profile").value = "aero7";
  dom.window.document
    .getElementById("te-advanced-profile")
    .dispatchEvent(new dom.window.Event("change"));
  assert.equal(
    dom.window.document.getElementById("te-advanced-colorway").disabled,
    false,
  );
  dom.window.document.getElementById("te-advanced-colorway").value = "pink";
  dom.window.document.getElementById("theme-editor-save").click();
  await new Promise((resolve) => setTimeout(resolve, 60));
  const savedAdvanced = requests.find(
    ([url, method]) => url === "/api/themes" && method === "POST",
  );
  assert.ok(savedAdvanced, "creating a theme sends POST /api/themes");
  assert.deepEqual(savedAdvanced[2].theme.advanced, {
    css: ".sidebar { color: #ff0000; }",
    motion: "lift",
    profile: "aero7",
    colorway: "pink",
  });
  assert.equal(
    dom.window.document.getElementById("theme-editor-background").hidden,
    true,
  );

  dom.window.document.getElementById("theme-new").click();
  dom.window.document.getElementById("te-name").value = "Inválido";
  dom.window.document.getElementById("te-advanced-css").value =
    ".sidebar { color: red !important; }";
  dom.window.document.getElementById("te-advanced-motion").value = "fade";
  const postsBeforeInvalid = requests.filter(
    ([url, method]) => url === "/api/themes" && method === "POST",
  ).length;
  dom.window.document.getElementById("theme-editor-save").click();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(
    dom.window.document.getElementById("theme-editor-background").hidden,
    false,
  );
  assert.match(
    dom.window.document.getElementById("theme-editor-notice").textContent,
    /CSS/,
  );
  assert.equal(
    requests.filter(
      ([url, method]) => url === "/api/themes" && method === "POST",
    ).length,
    postsBeforeInvalid,
  );
  dom.window.document.getElementById("theme-editor-close").click();

  const userEditButton = dom.window.document.querySelector(".user-edit");
  assert.ok(userEditButton, "user row has an edit button");
  userEditButton.click();
  assert.equal(
    dom.window.document.getElementById("user-editor-background").hidden,
    false,
  );
  assert.equal(dom.window.document.getElementById("u-title").textContent, "@ana");
  assert.equal(dom.window.document.getElementById("u-username").value, "ana");
  dom.window.document.getElementById("u-display").value = "Ana Maria";
  dom.window.document.getElementById("u-save").click();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.ok(
    requests.some(([url, method]) => url === "/api/usuarios/u1" && method === "PATCH"),
    "saving a user uses PATCH /api/usuarios/:id",
  );
  assert.equal(
    dom.window.document.getElementById("user-editor-background").hidden,
    true,
  );

  dom.window.document.getElementById("bots-new").click();
  assert.equal(
    dom.window.document.getElementById("bot-editor-background").hidden,
    false,
  );
  assert.equal(
    dom.window.document.getElementById("bot-editor-title").dataset.i18n,
    "bots.newBot",
  );
  assert.equal(
    dom.window.document.getElementById("b-save").dataset.i18n,
    "bots.create",
  );
  dom.window.document.getElementById("b-cancel").click();
  assert.equal(
    dom.window.document.getElementById("bot-editor-background").hidden,
    true,
  );

  const editButton = dom.window.document.querySelector(".bot-edit");
  assert.ok(editButton, "bot row has an edit button");
  editButton.click();
  assert.equal(
    dom.window.document.getElementById("bot-editor-background").hidden,
    false,
  );
  assert.equal(
    dom.window.document.getElementById("bot-editor-title").dataset.i18n,
    "bots.editBot",
  );
  assert.equal(
    dom.window.document.getElementById("b-save").dataset.i18n,
    "bots.save",
  );
  assert.equal(dom.window.document.getElementById("b-name").value, "Música");
  assert.equal(
    dom.window.document.getElementById("b-text-all").checked,
    false,
  );
  dom.window.document.getElementById("b-display").value = "Música Nova";
  dom.window.document.getElementById("b-save").click();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.ok(
    requests.some(([url, method]) => url === "/api/bots/b1" && method === "PATCH"),
    "saving an existing bot uses PATCH /api/bots/:id",
  );
  assert.equal(
    dom.window.document.getElementById("bot-editor-background").hidden,
    true,
  );

  dom.window.document.getElementById("tab-network").click();
  dom.window.document.getElementById("ban-target").value = "203.0.113.77";
  dom.window.document.getElementById("ban-reason").value = "flood";
  dom.window.document.getElementById("ban-type").value = "timeout";
  dom.window.document.getElementById("ban-minutes").value = "5";
  dom.window.document.getElementById("ban").click();
  await new Promise((resolve) => setTimeout(resolve, 80));
  const banPost = requests.find(
    ([url, method]) => url === "/api/banidos" && method === "POST",
  );
  assert.ok(banPost, "network tab posts a ban");
  assert.deepEqual(banPost[2], {
    alvoTipo: "ip",
    ip: "203.0.113.77",
    motivo: "flood",
    tipo: "timeout",
    minutos: 5,
  });

  assert.equal(errors.length, 0, errors.map(String).join("\n"));
  dom.window.close();
});
