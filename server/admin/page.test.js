import assert from "node:assert/strict";
import vm from "node:vm";
import { describe, it } from "node:test";
import { PAGINA } from "./page.js";

const inlineScript = () => {
  const match = /<script>([\s\S]*?)<\/script>/.exec(PAGINA);
  assert.ok(match, "admin page has an inline script");
  return match[1];
};

describe("admin page", () => {
  it("accepts several installers by selection and by drag-and-drop", () => {
    assert.match(PAGINA, /id="f-arquivo" type="file" multiple/);
    assert.match(PAGINA, /id="zona-arrastar"/);
    assert.match(PAGINA, /class="fila"/);
    assert.match(PAGINA, /installers\.dropTitle/);
  });

  it("classifies Android APKs and offers Android in the system picker", () => {
    assert.match(PAGINA, /Android \(APK\)/);
    assert.match(PAGINA, /"windows", "linux", "macos", "android"/);
  });

  it("has a Users tab to edit names and reset passwords", () => {
    assert.match(PAGINA, /id="aba-usuarios"/);
    assert.match(PAGINA, /id="usuarios-lista"/);
    assert.match(PAGINA, /id="u-usuario"/);
    assert.match(PAGINA, /id="u-exibicao"/);
    assert.match(PAGINA, /id="u-senha"/);
    assert.match(PAGINA, /\/api\/usuarios/);
  });

  it("updates the theme preview while colors or wallpaper change", () => {
    assert.match(PAGINA, /id="te-preview-bg"/);
    assert.match(PAGINA, /id="te-preview-light"/);
    assert.match(PAGINA, /id="te-ink-light"/);
    assert.match(PAGINA, /function updateThemePreview\(\)/);
    assert.match(PAGINA, /te-canvas"\)\.value/);
    assert.match(PAGINA, /URL\.createObjectURL\(file\)/);
  });

  it("offers the wallpaper picker inside the theme editor", () => {
    assert.match(PAGINA, /id="te-wallpaper"/);
    assert.match(PAGINA, /id="te-wallpaper-arquivo" type="file"/);
    assert.match(PAGINA, /accept="image\/png,image\/jpeg,image\/webp,image\/avif,image\/gif"/);
    assert.match(PAGINA, /te-wallpaper"\)\.onclick = \(\) => \$\("te-wallpaper-arquivo"\)\.click\(\)/);
  });

  it("opens theme file pickers from an explicit button click", () => {
    assert.match(PAGINA, /enviar\.onclick = \(\) => arquivo\.click\(\)/);
    assert.match(PAGINA, /arquivo\.value = ""/);
  });

  it("duplicates a theme and explains the schedule window", () => {
    assert.match(PAGINA, /themes\.duplicate/);
    assert.match(PAGINA, /\/duplicate/);
    assert.match(PAGINA, /themes\.windowAlways/);
    assert.match(PAGINA, /themes\.windowInvalid/);
  });

  it("has the full theme editor with background, palette, adjustments and sounds", () => {
    assert.match(PAGINA, /id="tema-editor-fundo"/);
    assert.match(PAGINA, /id="te-bg-tipo"/);
    assert.match(PAGINA, /id="te-sons"/);
    assert.match(PAGINA, /function abrirEditor\(item\)/);
    assert.match(PAGINA, /function salvarEditor\(\)/);
    assert.match(PAGINA, /\/api\/themes\/.*\/asset/);
  });

  it("deduplicates events that arrive from both load and the live stream", () => {
    assert.match(PAGINA, /const vistos = new Set\(\)/);
    assert.match(PAGINA, /if \(vistos\.has\(e\.id\)\) return;/);
  });

  it("parses the inline script as real JavaScript", () => {
    assert.doesNotThrow(() => new vm.Script(inlineScript()));
  });

  it("starts the initial log load and the live stream before newer tabs", () => {
    assert.match(PAGINA, /\n  load\(\);\n  ligar\(\);/);
    assert.match(PAGINA, /new EventSource\("\/api\/logs\/ao-vivo"\)/);
    assert.match(PAGINA, /iniciarPolling/);
    assert.match(PAGINA, /status\.polling/);
    assert.ok(
      PAGINA.indexOf("\n  load();\n  ligar();") <
        PAGINA.indexOf("// ---- temas"),
    );
  });

  it("keeps the templating regex escaped inside the generated page", () => {
    // The page is one big template literal: single backslashes would be eaten
    // before the browser sees the regular expression.
    assert.ok(PAGINA.includes("/\\{\\{(\\w+)\\}\\}/g"));
  });
});
