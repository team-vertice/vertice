import test from "node:test";
import assert from "node:assert/strict";
import { instanceLanguage, normalizeLanguage } from "./language.js";

test("instance language", async (t) => {
  await t.test("without a value, the default is Portuguese", () => {
    assert.equal(instanceLanguage(null), "pt");
    assert.equal(instanceLanguage(""), "pt");
  });

  await t.test("accepts the three languages and regional variants", () => {
    assert.equal(instanceLanguage("pt-BR"), "pt");
    assert.equal(instanceLanguage("en_US"), "en");
    assert.equal(instanceLanguage("es-419"), "es");
  });

  await t.test("an unknown value does not bring the instance down", () => {
    assert.equal(instanceLanguage("fr"), "pt");
    assert.equal(normalizeLanguage("fr"), null);
  });
});
