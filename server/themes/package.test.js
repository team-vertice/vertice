import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseThemePackage } from "./package.js";
import { createZip } from "../../shared/zip.js";

function bytes(text) {
  return Buffer.from(text);
}

describe("theme package parser", () => {
  it("preserves builtin sound overrides and remote media backgrounds", async () => {
    const parsed = await parseThemePackage(
      bytes(
        JSON.stringify({
          format: "vertice-theme",
          version: 1,
          theme: {
            name: "Legado com URL",
            background: {
              kind: "media",
              mime: "image/png",
              url: "https://exemplo.test/fundo.png",
            },
            overlay: 15,
            blur: 2,
            fit: "contain",
            position: "top",
            soundOverrides: {
              leave: { kind: "builtin", file: "leave.mp3" },
              join: { kind: "url", url: "https://exemplo.test/join.mp3" },
            },
          },
          assets: {},
        }),
      ),
    );
    assert.equal(parsed.name, "Legado com URL");
    assert.deepEqual(parsed.theme.background, {
      kind: "media",
      mime: "image/png",
      url: "https://exemplo.test/fundo.png",
    });
    assert.deepEqual(parsed.theme.soundOverrides, {
      leave: { kind: "builtin", file: "leave.mp3" },
      join: { kind: "url", url: "https://exemplo.test/join.mp3" },
    });
    assert.equal(parsed.backgroundAsset, null);
  });

  it("assigns unique placeholder ids for advanced assets in ZIP packages", async () => {
    const manifest = {
      format: "vertice-theme",
      version: 2,
      theme: {
        name: "ZIP duplicado",
        background: { kind: "solid", color: "#101312" },
        overlay: 0,
        blur: 0,
        fit: "cover",
        position: "center",
        advanced: {
          css: ".a { background: url([0]); } .b { background: url([1]); }",
          motion: "fade",
          assets: [
            { id: "mesmo-id", name: "a.png", mime: "image/png" },
            { id: "mesmo-id", name: "b.png", mime: "image/png" },
          ],
        },
        soundOverrides: {},
      },
      assets: {
        advanced: [
          { mime: "image/png", name: "a.png", file: "assets/a.png" },
          { mime: "image/png", name: "b.png", file: "assets/b.png" },
        ],
      },
    };
    const zip = createZip([
      { name: "theme.json", data: bytes(JSON.stringify(manifest)) },
      { name: "assets/a.png", data: bytes("A") },
      { name: "assets/b.png", data: bytes("B") },
    ]);
    const parsed = await parseThemePackage(Buffer.from(zip));
    const ids = parsed.theme.advanced.assets.map((asset) => asset.id);
    assert.deepEqual(ids, ["import-0", "import-1"]);
    assert.equal(ids[0] !== ids[1], true);
    assert.equal(parsed.advancedAssets[0].bytes.toString(), "A");
    assert.equal(parsed.advancedAssets[1].bytes.toString(), "B");
  });

  it("imports a zipped VS Code theme repository", async () => {
    const zip = createZip([
      {
        name: "meu-tema/styles.vertice-theme",
        data: bytes(".sidebar { background-image: url([0]); }"),
      },
      {
        name: "meu-tema/index.json",
        data: bytes(
          JSON.stringify({
            name: "Do Repositório",
            motion: "bloom",
            profile: "xp",
            colorway: "pink",
            images: [
              {
                index: 0,
                file: "images/fundo.png",
                name: "fundo.png",
                mime: "image/png",
                size: 4,
              },
            ],
            sounds: [
              {
                slot: "join",
                kind: "custom",
                file: "sounds/join.wav",
                name: "join.wav",
                mime: "audio/wav",
                size: 3,
              },
              {
                slot: "leave",
                kind: "default",
                file: "sounds/leave.mp3",
                name: "leave.mp3",
                mime: "audio/mpeg",
                size: 3,
              },
            ],
          }),
        ),
      },
      { name: "meu-tema/images/fundo.png", data: bytes("IMGS") },
      { name: "meu-tema/sounds/join.wav", data: bytes("SND") },
    ]);
    const parsed = await parseThemePackage(Buffer.from(zip));
    assert.equal(parsed.name, "Do Repositório");
    assert.equal(parsed.theme.advanced.motion, "bloom");
    assert.equal(parsed.theme.advanced.profile, "xp");
    assert.equal(parsed.theme.advanced.colorway, "pink");
    assert.equal(parsed.theme.advanced.assets.length, 1);
    assert.equal(parsed.advancedAssets[0].bytes.toString(), "IMGS");
    assert.equal(parsed.soundAssets.join.bytes.toString(), "SND");
    assert.equal(parsed.soundAssets.leave, undefined);
    assert.deepEqual(parsed.theme.soundOverrides, {});
  });

  it("rejects invalid files and missing ZIP assets", async () => {
    await assert.rejects(parseThemePackage(new Uint8Array()), /vazio/);
    await assert.rejects(parseThemePackage(bytes("não é json")), /não é um tema/);
    const zip = createZip([
      {
        name: "theme.json",
        data: bytes(
          JSON.stringify({
            format: "vertice-theme",
            version: 2,
            theme: {
              name: "Sem imagem",
              background: { kind: "solid", color: "#101312" },
              advanced: {
                css: ".a { background: url([0]); }",
                motion: "fade",
                assets: [{ id: "a", name: "a.png", mime: "image/png" }],
              },
            },
            assets: {
              advanced: [
                { mime: "image/png", name: "a.png", file: "assets/a.png" },
              ],
            },
          }),
        ),
      },
    ]);
    await assert.rejects(parseThemePackage(Buffer.from(zip)), /ausente no ZIP/);
  });
});
