import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PAGINA } from "./page.js";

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

  it("keeps the templating regex escaped inside the generated page", () => {
    // The page is one big template literal: single backslashes would be eaten
    // before the browser sees the regular expression.
    assert.ok(PAGINA.includes("/\\{\\{(\\w+)\\}\\}/g"));
  });
});
