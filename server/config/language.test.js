import test from "node:test";
import assert from "node:assert/strict";
import { instanceLanguage, normalizeLanguage } from "./language.js";

test("idioma da instância", async (t) => {
  await t.test("sem valor, o padrão é português", () => {
    assert.equal(instanceLanguage(null), "pt");
    assert.equal(instanceLanguage(""), "pt");
  });

  await t.test("aceita os três idiomas e variantes regionais", () => {
    assert.equal(instanceLanguage("pt-BR"), "pt");
    assert.equal(instanceLanguage("en_US"), "en");
    assert.equal(instanceLanguage("es-419"), "es");
  });

  await t.test("valor desconhecido não derruba a instância", () => {
    assert.equal(instanceLanguage("fr"), "pt");
    assert.equal(normalizeLanguage("fr"), null);
  });
});
