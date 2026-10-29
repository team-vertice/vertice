import test from "node:test";
import assert from "node:assert/strict";
import { idiomaDaInstancia, normalizarIdioma } from "./language.js";

test("idioma da instância", async (t) => {
  await t.test("sem valor, o padrão é português", () => {
    assert.equal(idiomaDaInstancia(null), "pt");
    assert.equal(idiomaDaInstancia(""), "pt");
  });

  await t.test("aceita os três idiomas e variantes regionais", () => {
    assert.equal(idiomaDaInstancia("pt-BR"), "pt");
    assert.equal(idiomaDaInstancia("en_US"), "en");
    assert.equal(idiomaDaInstancia("es-419"), "es");
  });

  await t.test("valor desconhecido não derruba a instância", () => {
    assert.equal(idiomaDaInstancia("fr"), "pt");
    assert.equal(normalizarIdioma("fr"), null);
  });
});
