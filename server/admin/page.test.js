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

  it("keeps the templating regex escaped inside the generated page", () => {
    // The page is one big template literal: single backslashes would be eaten
    // before the browser sees the regular expression.
    assert.ok(PAGINA.includes("/\\{\\{(\\w+)\\}\\}/g"));
  });
});
