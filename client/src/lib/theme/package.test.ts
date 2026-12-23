import { beforeEach, describe, expect, it } from "vitest";
import {
  exportThemePackage,
  readThemePackage,
} from "./package";
import {
  readThemeAsset,
  saveThemeAsset,
} from "./local-library";
import { createZip, readZip } from "@shared/zip";
import type { Theme } from "@/types/theme";

function bytesOf(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

async function blobText(blob: Blob | undefined): Promise<string> {
  if (!blob) return "";
  return new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()));
}

describe("theme package ZIP", () => {
  const createdAssets: string[] = [];

  beforeEach(() => {
    localStorage.clear();
  });

  async function saveAsset(text: string, mime: string, name: string) {
    const id = await saveThemeAsset(
      new Blob([bytesOf(text) as BlobPart], { type: mime }),
      { name, mime },
    );
    createdAssets.push(id);
    return id;
  }

  it("exports a ZIP with binary assets and imports it back", async () => {
    const backgroundId = await saveAsset("PNGDATA", "image/png", "fundo.png");
    const soundId = await saveAsset("MP3DATA", "audio/mpeg", "entrar.mp3");
    const advancedId = await saveAsset("WEBP", "image/webp", "icone.webp");
    const theme: Theme = {
      id: "theme-orig",
      name: "Tema ZIP",
      origin: "device",
      background: {
        kind: "media",
        assetId: backgroundId,
        mime: "image/png",
      },
      overlay: 30,
      blur: 4,
      fit: "contain",
      position: "top",
      palette: { accent: "#112233", canvas: "#010203" },
      advanced: {
        css: ".sidebar { background-image: url([0]); }",
        motion: "glide",
        profile: "xp",
        colorway: "pink",
        assets: [
          {
            id: advancedId,
            name: "icone.webp",
            mime: "image/webp",
            size: 4,
          },
        ],
      },
      soundPackId: "builtin-standard",
      soundOverrides: {
        join: { kind: "asset", assetId: soundId },
        leave: { kind: "builtin", file: "leave.mp3" },
      },
    };
    const blob = await exportThemePackage(theme);
    expect(blob.type).toBe("application/zip");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(Array.from(bytes.slice(0, 2))).toEqual([0x50, 0x4b]);
    const entries = await readZip(bytes);
    expect([...entries.keys()].sort()).toEqual([
      "assets/background.png",
      "assets/images/000.webp",
      "assets/sounds/join.mp3",
      "theme.json",
    ]);
    const manifest = JSON.parse(
      new TextDecoder().decode(entries.get("theme.json")),
    ) as {
      version: number;
      assets: {
        background: { file: string };
        advanced: Array<{ file: string }>;
        sounds: Record<string, { file: string }>;
      };
    };
    expect(manifest.version).toBe(2);
    expect(manifest.assets.background.file).toBe("assets/background.png");
    expect(manifest.assets.advanced[0]?.file).toBe("assets/images/000.webp");
    expect(manifest.assets.sounds.join?.file).toBe("assets/sounds/join.mp3");

    const file = new File([bytes as BlobPart], "Tema ZIP.zip", {
      type: "application/zip",
    });
    const imported = await readThemePackage(file);
    expect(imported.theme.name).toBe("Tema ZIP");
    expect(imported.theme.overlay).toBe(30);
    expect(imported.theme.fit).toBe("contain");
    expect(imported.theme.palette).toEqual({
      accent: "#112233",
      canvas: "#010203",
    });
    expect(imported.theme.advanced?.css).toBe(
      ".sidebar { background-image: url([0]); }",
    );
    expect(imported.theme.advanced?.profile).toBe("xp");
    expect(imported.theme.advanced?.colorway).toBe("pink");
    expect(imported.theme.background.kind).toBe("media");
    if (imported.theme.background.kind !== "media")
      throw new Error("expected media background");
    expect(imported.theme.background.assetId).not.toBe(backgroundId);
    expect(imported.theme.background.assetId).toBeTruthy();
    expect(imported.assets.background).toBe(
      imported.theme.background.assetId,
    );
    const backgroundAsset = await readThemeAsset(
      imported.theme.background.assetId!,
    );
    expect(await blobText(backgroundAsset?.blob)).toBe("PNGDATA");

    const importedAdvanced = imported.theme.advanced?.assets?.[0];
    expect(importedAdvanced?.id).not.toBe(advancedId);
    expect(importedAdvanced?.name).toBe("icone.webp");
    const advancedAsset = await readThemeAsset(importedAdvanced!.id);
    expect(await blobText(advancedAsset?.blob)).toBe("WEBP");

    const join = imported.theme.soundOverrides?.join;
    expect(join?.kind).toBe("asset");
    if (join?.kind === "asset") {
      expect(join.assetId).not.toBe(soundId);
      expect(imported.assets.sounds.join).toBe(join.assetId);
      const soundAsset = await readThemeAsset(join.assetId);
      expect(await blobText(soundAsset?.blob)).toBe("MP3DATA");
    }
    expect(imported.theme.soundOverrides?.leave).toEqual({
      kind: "builtin",
      file: "leave.mp3",
    });
  });

  it("keeps importing legacy .vertice-theme JSON packages", async () => {
    const payload = {
      format: "vertice-theme",
      version: 1,
      theme: {
        name: "Legado",
        background: { kind: "media", mime: "image/png" },
        overlay: 10,
        blur: 1,
        fit: "cover",
        position: "center",
        palette: { accent: "#ff0000" },
        advanced: { css: ".a { color: red; }", motion: "fade" },
        soundPackId: null,
        soundOverrides: {},
      },
      assets: {
        background: {
          mime: "image/png",
          name: "velho.png",
          data: btoa("OLD-BG"),
        },
        sounds: {
          join: {
            mime: "audio/wav",
            name: "join.wav",
            data: btoa("OLD-SOUND"),
          },
        },
      },
    };
    const file = new File(
      [JSON.stringify(payload)],
      "Legado.vertice-theme",
      { type: "application/vnd.vertice.theme+json" },
    );
    const imported = await readThemePackage(file);
    expect(imported.theme.name).toBe("Legado");
    expect(imported.theme.overlay).toBe(10);
    expect(imported.theme.advanced?.css).toBe(".a { color: red; }");
    expect(imported.theme.background.kind).toBe("media");
    if (imported.theme.background.kind !== "media")
      throw new Error("expected media background");
    expect(
      await blobText((await readThemeAsset(imported.theme.background.assetId!))?.blob),
    ).toBe("OLD-BG");
    const join = imported.theme.soundOverrides?.join;
    expect(join?.kind).toBe("asset");
    if (join?.kind === "asset") {
      expect(
        await blobText((await readThemeAsset(join.assetId))?.blob),
      ).toBe("OLD-SOUND");
    }
  });

  it("imports a zipped legacy package and a repository folder ZIP", async () => {
    const legacyPayload = {
      format: "vertice-theme",
      version: 1,
      theme: {
        name: "Legado em ZIP",
        background: { kind: "solid", color: "#123456" },
        overlay: 5,
        blur: 0,
        fit: "cover",
        position: "center",
        advanced: { css: "", motion: "fade" },
      },
      assets: {},
    };
    const legacyZip = createZip([
      {
        name: "copia/antigo.vertice-theme",
        data: bytesOf(JSON.stringify(legacyPayload)),
      },
    ]);
    const legacy = await readThemePackage(
      new File([legacyZip as BlobPart], "antigo.zip", {
        type: "application/zip",
      }),
    );
    expect(legacy.theme.name).toBe("Legado em ZIP");
    expect(legacy.theme.overlay).toBe(5);

    const repoZip = createZip([
      {
        name: "meu-tema/styles.vertice-theme",
        data: bytesOf(".sidebar { background-image: url([0]); }"),
      },
      {
        name: "meu-tema/index.json",
        data: bytesOf(
          JSON.stringify({
            themeId: "theme-repo",
            name: "Do Repositório",
            motion: "fade",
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
      { name: "meu-tema/images/fundo.png", data: bytesOf("PNG!") },
      { name: "meu-tema/sounds/join.wav", data: bytesOf("WAV") },
    ]);
    const repo = await readThemePackage(
      new File([repoZip as BlobPart], "repositorio.zip", {
        type: "application/zip",
      }),
    );
    expect(repo.theme.name).toBe("Do Repositório");
    expect(repo.theme.advanced?.css).toBe(
      ".sidebar { background-image: url([0]); }",
    );
    const image = repo.theme.advanced?.assets?.[0];
    expect(image?.name).toBe("fundo.png");
    expect(await blobText((await readThemeAsset(image!.id))?.blob)).toBe(
      "PNG!",
    );
    const join = repo.theme.soundOverrides?.join;
    expect(join?.kind).toBe("asset");
    if (join?.kind === "asset") {
      expect(await blobText((await readThemeAsset(join.assetId))?.blob)).toBe(
        "WAV",
      );
    }
    expect(repo.theme.soundOverrides?.leave).toBeUndefined();
  });

  it("rejects non-theme files and missing assets", async () => {
    await expect(
      readThemePackage(
        new File(["not json"], "x.zip", { type: "application/zip" }),
      ),
    ).rejects.toThrow(/not a Vértice theme|ZIP/i);
    const emptyZip = createZip([
      { name: "readme.txt", data: bytesOf("hello") },
    ]);
    await expect(
      readThemePackage(
        new File([emptyZip as BlobPart], "vazio.zip", {
          type: "application/zip",
        }),
      ),
    ).rejects.toThrow(/not a Vértice theme/i);
    const brokenZip = createZip([
      {
        name: "theme.json",
        data: bytesOf(
          JSON.stringify({
            format: "vertice-theme",
            version: 2,
            theme: {
              name: "Quebrado",
              background: { kind: "media", mime: "image/png" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
            },
            assets: {
              background: {
                mime: "image/png",
                name: "fundo.png",
                file: "assets/background.png",
              },
            },
          }),
        ),
      },
    ]);
    await expect(
      readThemePackage(
        new File([brokenZip as BlobPart], "quebrado.zip", {
          type: "application/zip",
        }),
      ),
    ).rejects.toThrow(/ausente no ZIP/i);
  });
});
