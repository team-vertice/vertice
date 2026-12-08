import assert from "node:assert/strict";
import { test } from "node:test";
import { createOfficialThemes } from "./official.js";

test("official catalog exposes themes and their sound packs", () => {
  const catalog = createOfficialThemes();
  const data = catalog.catalog();
  assert.equal(data.version, 1);
  assert.ok(data.themes.length >= 1);
  assert.ok(data.packs.length >= 1);
  const ids = new Set(data.themes.map((theme) => theme.id));
  assert.equal(ids.size, data.themes.length);
  const packIds = new Set(data.packs.map((pack) => pack.id));
  for (const theme of data.themes) {
    assert.equal(theme.origin, "official");
    assert.ok(theme.name);
    if (theme.soundPackId) assert.ok(packIds.has(theme.soundPackId));
  }
  for (const pack of data.packs) assert.equal(pack.origin, "official");
});

test("official catalog is a copy, not shared mutable state", () => {
  const catalog = createOfficialThemes();
  const first = catalog.catalog();
  first.themes[0].name = "Changed";
  assert.notEqual(catalog.catalog().themes[0].name, "Changed");
});
