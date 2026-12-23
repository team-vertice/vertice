import { beforeEach, describe, expect, it, vi } from "vitest";
import { sourceForSlot } from "@/lib/audio/sound-packs";
import { BUILTIN_THEMES, DEFAULT_PALETTE } from "@/lib/theme/presets";
import {
  DEVICE_LIBRARY_KEY,
  DEVICE_PREFERENCES_PREFIX,
} from "@/lib/theme/local-library";
import { saveThemeAsset as saveLegacyAsset, themeStorageKey } from "@/lib/theme/storage";
import { readThemeAsset, saveThemeAsset } from "@/lib/theme/local-library";
import { useTheme } from "./theme";
import { useCall } from "./call";

const session = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("@/lib/runtime", () => ({
  signalingChannel: () => session,
}));

const baseDraft = {
  backgroundKind: "solid" as const,
  color: "#123456",
  from: "#112233",
  to: "#223344",
  angle: 135,
  overlay: 20,
  blur: 2,
  fit: "cover" as const,
  position: "center",
  palette: DEFAULT_PALETTE,
  soundPackId: null,
  soundOverrides: {},
};

describe("theme store", () => {
  beforeEach(async () => {
    localStorage.clear();
    session.token = null;
    useCall.setState({ profile: null });
    useTheme.setState({
      ready: false,
      themes: [],
      packs: [],
      accountThemes: [],
      scope: "local",
      accountLinks: {},
      serverThemes: [],
      serverPacks: [],
      serverUrl: null,
      serverCache: {},
      activeId: "preset-vertice",
      selectedPackId: null,
      dismissedForced: [],
      baselineId: null,
      forced: null,
      ownerId: null,
      accountBusy: false,
      accountError: null,
    });
    await useTheme.getState().load();
  });

  it("creates, applies and persists a local theme", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Blue",
    });
    expect(theme.origin).toBe("device");
    expect(theme.sync).toBeUndefined();
    expect(useTheme.getState().themes).toHaveLength(1);

    useTheme.getState().applyTheme(theme.id);
    expect(useTheme.getState().activeId).toBe(theme.id);
    const preferences = JSON.parse(
      localStorage.getItem(
        `${DEVICE_PREFERENCES_PREFIX}${encodeURIComponent("local|guest")}`,
      ) ?? "{}",
    );
    expect(preferences.activeId).toBe(theme.id);
    const library = JSON.parse(
      localStorage.getItem(DEVICE_LIBRARY_KEY) ?? "{}",
    );
    expect(library.themes[0].name).toBe("Blue");
  });

  it("publishes and unpublishes local themes on the host's embedded server", async () => {
    const publish = vi.fn(async (_input: unknown) => ({
      ok: true,
      id: "host-theme-1",
    }));
    const unpublish = vi.fn(async (_id: string) => ({ ok: true }));
    const servidor = vi.fn(async () => ({
      emUso: "http://localhost:8081",
      configurado: null,
      embutido: true,
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 404,
        json: async () => ({}),
      })),
    );
    window.vertice = {
      desktop: true,
      platform: "linux",
      themes: { publish, unpublish },
      servidor,
    } as never;
    try {
      const theme = await useTheme.getState().saveTheme({
        ...baseDraft,
        name: "Sala",
        published: true,
      });
      expect(publish).toHaveBeenCalledTimes(1);
      expect(publish.mock.calls[0]?.[0]).toMatchObject({
        name: "Sala",
        forced: false,
      });
      expect(theme).toMatchObject({
        published: true,
        publishedId: "host-theme-1",
      });

      useTheme.setState({
        serverThemes: [
          {
            id: "host-theme-1",
            name: "Sala",
            origin: "local-host",
            background: { kind: "solid", color: "#123456" },
            overlay: 20,
            blur: 2,
            fit: "cover",
            position: "center",
            forced: true,
          },
        ],
      });
      await useTheme.getState().saveTheme({
        ...baseDraft,
        id: theme.id,
        name: "Sala editada",
        published: true,
      });
      expect(publish).toHaveBeenCalledTimes(2);
      expect(publish.mock.calls[1]?.[0]).toMatchObject({
        publishedId: "host-theme-1",
        name: "Sala editada",
        forced: true,
      });

      await useTheme.getState().saveTheme({
        ...baseDraft,
        id: theme.id,
        name: "Sala editada",
        published: false,
      });
      expect(unpublish).toHaveBeenCalledWith("host-theme-1");
      expect(useTheme.getState().themes[0]?.publishedId).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
      delete window.vertice;
    }
  });

  it("does not publish from a page served by another local-mode host", async () => {
    const publish = vi.fn(async (_input: unknown) => ({
      ok: true,
      id: "other-host-theme",
    }));
    window.vertice = {
      desktop: true,
      platform: "linux",
      themes: { publish, unpublish: vi.fn() },
      servidor: vi.fn(async () => ({
        emUso: "http://10.240.0.2:8081",
        configurado: "vpn:479193c729f0f2f8.nuuvia.vpn",
        embutido: false,
      })),
    } as never;
    try {
      const theme = await useTheme.getState().saveTheme({
        ...baseDraft,
        name: "Remoto",
        published: true,
      });
      expect(publish).not.toHaveBeenCalled();
      expect(theme.published).toBe(false);
    } finally {
      delete window.vertice;
    }
  });

  it("keeps advanced settings when publishing a theme to the embedded server", async () => {
    const publish = vi.fn(async (_input: unknown) => ({
      ok: true,
      id: "advanced-published",
    }));
    window.vertice = {
      desktop: true,
      platform: "linux",
      themes: { publish, unpublish: vi.fn() },
      servidor: vi.fn(async () => ({
        emUso: "http://localhost:8081",
        configurado: null,
        embutido: true,
      })),
    } as never;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 404,
        json: async () => ({}),
      })),
    );
    try {
      const advanced = {
        css: "",
        motion: "glide" as const,
        profile: "xp" as const,
        colorway: "pink" as const,
      };
      const theme = await useTheme.getState().saveAdvancedTheme(
        { name: "Avançado", advanced },
        {},
      );
      await useTheme.getState().saveTheme({
        ...baseDraft,
        id: theme.id,
        name: "Avançado",
        published: true,
      });
      expect(publish).toHaveBeenCalledTimes(1);
      expect(publish.mock.calls[0]?.[0]).toMatchObject({
        name: "Avançado",
        theme: { advanced },
      });
    } finally {
      vi.unstubAllGlobals();
      delete window.vertice;
    }
  });

  it("applies advanced settings from a server theme and keeps them when duplicated", async () => {
    const advanced = {
      css: "",
      motion: "lift",
      profile: "retro95",
      colorway: "graphite",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: null,
          themes: [
            {
              id: "advanced-server",
              name: "Advanced",
              origin: "server-event",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              advanced,
            },
          ],
          packs: [],
        }),
      })),
    );
    try {
      await useTheme.getState().loadServerThemes("http://advanced.test");
      useTheme.getState().applyTheme("advanced-server");
      expect(document.documentElement.dataset.themeMotion).toBe("lift");
      expect(document.documentElement.dataset.themeProfile).toBe("retro95");
      expect(document.documentElement.dataset.themeColorway).toBe("graphite");

      const copy = await useTheme.getState().duplicateTheme("advanced-server");
      expect(copy?.origin).toBe("device");
      expect(copy?.advanced?.profile).toBe(advanced.profile);
      expect(copy?.advanced?.motion).toBe(advanced.motion);
      expect(copy?.advanced?.colorway).toBe(advanced.colorway);
      expect(copy?.advanced?.css).toContain(".app-shell");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("stores and validates sequential advanced asset references", async () => {
    const asset = {
      id: "4b8730f6-368c-4ca8-92ae-42c88e27144b",
      name: "texture.png",
      mime: "image/png",
      size: 1234,
    };
    const theme = await useTheme.getState().saveAdvancedTheme(
      {
        name: "Com arquivo",
        advanced: {
          css: ".sidebar { background-image: url([0]); }",
          motion: "fade",
          assets: [asset],
        },
      },
      {},
    );
    expect(theme.advanced?.assets).toEqual([asset]);
    expect(theme.advanced?.css).toContain("url([0])");
    await expect(
      useTheme.getState().saveAdvancedTheme(
        {
          name: "Sem arquivo",
          advanced: {
            css: ".sidebar { background-image: url([0]); }",
            motion: "fade",
          },
        },
        {},
      ),
    ).rejects.toThrow("asset");
  });

  it("converts inline Base64 images to indexed assets when saving", async () => {
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==";
    const theme = await useTheme.getState().saveAdvancedTheme(
      {
        name: "Base64 theme",
        advanced: {
          css: `.sidebar { background-image: url("data:image/png;base64,${png}"), url([0]); }`,
          motion: "fade",
          assets: [
            {
              id: "existing-asset",
              name: "existing.png",
              mime: "image/png",
              size: 10,
            },
          ],
        },
      },
      {},
    );
    expect(theme.advanced?.css).toBe(
      ".sidebar { background-image: url([1]), url([0]); }",
    );
    expect(theme.advanced?.assets).toHaveLength(2);
    expect(theme.advanced?.assets?.[1]).toMatchObject({
      name: "inline-2.png",
      mime: "image/png",
      size: 70,
    });
    const asset = await readThemeAsset(theme.advanced!.assets![1]!.id);
    expect(asset?.blob.size).toBe(70);
  });

  it("converts inline Base64 images to indexed assets when duplicating", async () => {
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==";
    useTheme.setState({
      themes: [
        {
          id: "base64-source",
          name: "Base64 source",
          origin: "device",
          background: { kind: "solid", color: "#101312" },
          overlay: 0,
          blur: 0,
          fit: "cover",
          position: "center",
          advanced: {
            css: `.sidebar { background-image: url("data:image/png;base64,${png}"); }`,
            motion: "fade",
          },
        },
      ],
    });
    const copy = await useTheme.getState().duplicateTheme("base64-source");
    expect(copy?.advanced?.css).toBe(
      ".sidebar { background-image: url([0]); }",
    );
    expect(copy?.advanced?.assets).toHaveLength(1);
    const asset = await readThemeAsset(copy!.advanced!.assets![0]!.id);
    expect(asset?.blob.size).toBe(70);
  });

  it("copies a media background as an indexed asset when duplicating", async () => {
    const source = await useTheme.getState().saveTheme(
      { ...baseDraft, name: "Com fundo", backgroundKind: "media" },
      {
        background: new File([new Uint8Array([137, 80, 78, 71])], "bg.png", {
          type: "image/png",
        }),
      },
    );
    expect(source.background.kind).toBe("media");
    const copy = await useTheme.getState().duplicateTheme(source.id);
    expect(copy?.background.kind).toBe("media");
    const assetId =
      copy?.background.kind === "media" ? copy.background.assetId : undefined;
    expect(assetId).toBeTruthy();
    const assets = copy?.advanced?.assets ?? [];
    const index = assets.findIndex((asset) => asset.id === assetId);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(copy?.advanced?.css).toContain(`url([${index}])`);
  });

  it("uploads and caches advanced CSS assets when saving to the account", async () => {
    session.token = "token";
    useCall.setState({ profile: { id: "user-a" } as never });
    await useTheme.getState().setOwner("user-a");
    const localAssetId = await saveThemeAsset(
      new File([new Uint8Array([9, 8, 7])], "tex.png", {
        type: "image/png",
      }),
      { name: "tex.png", mime: "image/png" },
    );
    const theme = await useTheme.getState().saveAdvancedTheme(
      {
        name: "Conta asset",
        advanced: {
          css: ".sidebar { background-image: url([0]); }",
          motion: "fade",
          assets: [
            {
              id: localAssetId,
              name: "tex.png",
              mime: "image/png",
              size: 3,
            },
          ],
        },
      },
      {},
    );
    const remote = {
      id: "remote-adv",
      name: "Conta asset",
      origin: "account",
      background: { kind: "solid" as const, color: "#123456" },
      overlay: 0,
      blur: 0,
      fit: "cover" as const,
      position: "center",
      palette: DEFAULT_PALETTE,
      advanced: {
        css: ".sidebar { background-image: url([0]); }",
        motion: "fade",
        assets: [
          {
            id: "local-inline",
            name: "tex.png",
            mime: "image/png",
            size: 3,
          },
        ],
      },
      soundOverrides: {},
      sync: { state: "synced" as const, remoteId: "remote-adv", version: 1 },
    };
    const uploads: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const parsed = new URL(String(input));
        if (parsed.pathname.endsWith("/asset")) {
          uploads.push(parsed.search);
          return {
            ok: true,
            status: 201,
            json: async () => ({
              asset: {
                id: "server-adv-asset",
                url: `${parsed.origin}${parsed.pathname}/server-adv-asset`,
                mime: "image/png",
                size: 3,
              },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ theme: remote }),
        };
      }),
    );
    try {
      await useTheme.getState().uploadTheme(theme.id);
      expect(uploads).toEqual(["?kind=advanced&slot=0"]);
      const account = useTheme.getState().accountThemes[0];
      const asset = account?.advanced?.assets?.[0];
      expect(asset?.id).toMatch(/^account-cache:/);
      expect(asset?.url).toContain("/asset/server-adv-asset");
      const cached = await readThemeAsset(asset!.id);
      expect([...new Uint8Array(await cached!.blob.arrayBuffer())]).toEqual([
        9, 8, 7,
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sends advanced CSS assets when publishing to the host server", async () => {
    const publish = vi.fn(async (_input: unknown) => ({
      ok: true,
      id: "host-adv",
    }));
    const unpublish = vi.fn(async (_id: string) => ({ ok: true }));
    const servidor = vi.fn(async () => ({
      emUso: "http://localhost:8081",
      configurado: null,
      embutido: true,
    }));
    window.vertice = {
      desktop: true,
      platform: "linux",
      themes: { publish, unpublish },
      servidor,
    } as never;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 404,
        json: async () => ({}),
      })),
    );
    try {
      const assetId = await saveThemeAsset(
        new File([new Uint8Array([4, 5, 6])], "publish.png", {
          type: "image/png",
        }),
        { name: "publish.png", mime: "image/png" },
      );
      const theme = await useTheme.getState().saveAdvancedTheme(
        {
          name: "Com asset",
          advanced: {
            css: ".sidebar { background-image: url([0]); }",
            motion: "fade",
            assets: [
              {
                id: assetId,
                name: "publish.png",
                mime: "image/png",
                size: 3,
              },
            ],
          },
        },
        {},
      );
      await useTheme.getState().publishTheme(theme.id, true);
      expect(publish).toHaveBeenCalledTimes(1);
      const payload = publish.mock.calls[0]?.[0] as {
        advancedAssets?: Record<
          string,
          { bytes: Uint8Array; mime: string; name: string }
        >;
      };
      expect(payload.advancedAssets?.["0"]).toMatchObject({
        mime: "image/png",
        name: "publish.png",
      });
      expect([...payload.advancedAssets!["0"]!.bytes]).toEqual([4, 5, 6]);
    } finally {
      vi.unstubAllGlobals();
      delete window.vertice;
    }
  });

  it("builds an editor snapshot with CSS, images, sounds and defaults", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const assetId = await saveThemeAsset(
      new File([png], "fundo.png", { type: "image/png" }),
      { name: "fundo.png", mime: "image/png" },
    );
    const theme = await useTheme.getState().saveAdvancedTheme(
      {
        name: "Snap",
        advanced: {
          css: ".sidebar { background-image: url([0]); }",
          motion: "fade",
          assets: [
            { id: assetId, name: "fundo.png", mime: "image/png", size: 3 },
          ],
        },
      },
      {
        join: new File([new Uint8Array([1, 2, 3, 4])], "join.wav", {
          type: "audio/wav",
        }),
      },
    );
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      const extension = url.split(".").pop()?.split(/[?#]/)[0] ?? "mp3";
      const mime = extension === "wav" ? "audio/wav" : "audio/mpeg";
      return {
        ok: true,
        status: 200,
        blob: async () => new Blob([new Uint8Array([9, 9])], { type: mime }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const snapshot = await useTheme.getState().buildEditorSnapshot(theme.id);
      expect(snapshot).toBeTruthy();
      expect(snapshot?.themeId).toBe(theme.id);
      expect(snapshot?.css).toContain("url([0])");
      expect(snapshot?.images).toHaveLength(1);
      expect(snapshot?.images[0]).toMatchObject({
        index: 0,
        assetId,
        name: "fundo.png",
        mime: "image/png",
      });
      expect(
        [...Buffer.from(snapshot!.images[0]!.dataBase64!, "base64")],
      ).toEqual([...png]);
      expect(snapshot?.sounds).toHaveLength(10);
      const join = snapshot?.sounds.find((sound) => sound.slot === "join");
      expect(join?.kind).toBe("custom");
      expect(join?.assetId).toBeTruthy();
      expect(join?.mime).toBe("audio/wav");
      expect(
        [...Buffer.from(join!.dataBase64!, "base64")],
      ).toEqual([1, 2, 3, 4]);
      const leave = snapshot?.sounds.find((sound) => sound.slot === "leave");
      expect(leave?.kind).toBe("default");
      expect(snapshot?.soundDefaults).toHaveLength(10);
      expect(
        snapshot?.soundDefaults.every((sound) => sound.kind === "default"),
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("stages, commits and discards editor changes with asset mapping", async () => {
    const theme = await useTheme.getState().saveAdvancedTheme(
      { name: "Editor", advanced: { css: "", motion: "fade" } },
      {},
    );
    const base = JSON.parse(JSON.stringify(useTheme.getState().themes[0]));
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 7, 7]);
    const audio = new Uint8Array([1, 2, 3, 4, 5]);
    const payload = {
      css: ".sidebar { background-image: url([0]); }",
      images: [
        {
          index: 0,
          assetId: "repo-image-id",
          name: "novo.png",
          mime: "image/png",
          size: png.length,
          dataBase64: Buffer.from(png).toString("base64"),
        },
      ],
      sounds: [
        {
          slot: "join" as const,
          kind: "custom" as const,
          assetId: "repo-sound-id",
          name: "join.wav",
          mime: "audio/wav",
          size: audio.length,
          dataBase64: Buffer.from(audio).toString("base64"),
        },
        {
          slot: "leave" as const,
          kind: "default" as const,
          name: "leave.mp3",
          mime: "audio/mpeg",
        },
      ],
    };

    const staged = await useTheme.getState().stageEditorTheme(theme.id, payload);
    expect(staged.ok).toBe(true);
    expect(staged.imageAssetIds?.[0]).toBeTruthy();
    expect(staged.imageAssetIds?.[0]).not.toBe("repo-image-id");
    expect(staged.soundAssetIds?.join).toBeTruthy();
    expect(useTheme.getState().themes[0]?.advanced?.css).toContain("url([0])");
    expect(useTheme.getState().themes[0]?.soundOverrides?.join).toEqual({
      kind: "asset",
      assetId: staged.soundAssetIds!.join,
    });
    expect(useTheme.getState().themes[0]?.soundOverrides?.leave).toBeUndefined();
    // Staging does not persist the library.
    const storedBeforeCommit = JSON.parse(
      localStorage.getItem(DEVICE_LIBRARY_KEY) ?? "{}",
    );
    expect(storedBeforeCommit.themes?.[0]?.advanced?.css ?? "").toBe("");

    await useTheme.getState().restoreEditorTheme(base as never);
    expect(useTheme.getState().themes[0]?.advanced?.css ?? "").toBe("");
    expect(useTheme.getState().themes[0]?.soundOverrides?.join).toBeUndefined();

    const committed = await useTheme
      .getState()
      .commitEditorTheme(theme.id, payload);
    expect(committed.ok).toBe(true);
    expect(committed.imageAssetIds?.[0]).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem(DEVICE_LIBRARY_KEY) ?? "{}");
    expect(stored.themes?.[0]?.advanced?.css).toContain("url([0])");
    expect(stored.themes?.[0]?.advanced?.assets?.[0]?.id).toBe(
      committed.imageAssetIds?.[0],
    );
    expect(stored.themes?.[0]?.soundOverrides?.join?.assetId).toBe(
      committed.soundAssetIds?.join,
    );
    expect(stored.themes?.[0]?.soundOverrides?.leave).toBeUndefined();

    const invalid = await useTheme.getState().commitEditorTheme(theme.id, {
      ...payload,
      css: ".sidebar { color: red !important; }",
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.code).toBe("invalid-css");
    const invalidStructure = await useTheme.getState().commitEditorTheme(theme.id, {
      ...payload,
      css: ".sidebar { color: red;",
    });
    expect(invalidStructure.ok).toBe(false);
    expect(invalidStructure.code).toBe("invalid-css");
    expect(invalidStructure.diagnostics?.[0]?.message).toContain(
      "Bloco CSS não fechado",
    );
    // The failed commit did not alter the saved theme.
    const storedAfterFailure = JSON.parse(
      localStorage.getItem(DEVICE_LIBRARY_KEY) ?? "{}",
    );
    expect(storedAfterFailure.themes?.[0]?.advanced?.css).toContain("url([0])");
  });

  it("previews valid CSS in memory and rejects invalid CSS", async () => {
    const theme = await useTheme.getState().saveAdvancedTheme(
      { name: "Preview", advanced: { css: ".a { color: red; }", motion: "fade" } },
      {},
    );
    const storedBefore = localStorage.getItem(DEVICE_LIBRARY_KEY);
    const ok = useTheme.getState().previewEditorCss(theme.id, ".a { color: blue; }");
    expect(ok.ok).toBe(true);
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: blue; }",
    );
    expect(localStorage.getItem(DEVICE_LIBRARY_KEY)).toBe(storedBefore);
    const invalid = useTheme.getState().previewEditorCss(
      theme.id,
      ".a { color: blue !important; }",
    );
    expect(invalid.ok).toBe(false);
    expect(invalid.code).toBe("invalid-css");
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: blue; }",
    );
    const invalidVar = useTheme.getState().previewEditorCss(
      theme.id,
      ".a { color: var(#ff0000, red); }",
    );
    expect(invalidVar.ok).toBe(false);
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: blue; }",
    );
    const missingBrace = useTheme.getState().previewEditorCss(
      theme.id,
      ".a { color: blue;",
    );
    expect(missingBrace.ok).toBe(false);
    expect(missingBrace.code).toBe("invalid-css");
    expect(missingBrace.diagnostics?.[0]?.message).toContain(
      "Bloco CSS não fechado",
    );
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: blue; }",
    );
    const missingColon = useTheme.getState().previewEditorCss(
      theme.id,
      ".a {\n  color blue;\n}",
    );
    expect(missingColon.ok).toBe(false);
    expect(missingColon.diagnostics?.[0]?.line).toBe(2);
    expect(missingColon.diagnostics?.[0]?.message).toContain('falta ":"');
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: blue; }",
    );
    const badHex = useTheme.getState().previewEditorCss(
      theme.id,
      ".a { color: #12345; }",
    );
    expect(badHex.ok).toBe(false);
    expect(badHex.diagnostics?.[0]?.message).toContain("Cor hexadecimal");
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: blue; }",
    );
    const emptyValue = useTheme.getState().previewEditorCss(
      theme.id,
      ".a { color: ; background-color: blue; }",
    );
    expect(emptyValue.ok).toBe(true);
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: ; background-color: blue; }",
    );
  });

  it("synchronizes previews and committed changes between server views", async () => {
    const theme = await useTheme.getState().saveAdvancedTheme(
      { name: "Sync", advanced: { css: ".a { color: red; }", motion: "fade" } },
      {},
    );
    useTheme.getState().syncEditorPreview(theme.id, ".a { color: green; }");
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: green; }",
    );
    // A live preview stays in memory until another view commits it.
    const stored = JSON.parse(localStorage.getItem(DEVICE_LIBRARY_KEY) ?? "{}");
    expect(stored.themes?.[0]?.advanced?.css).toBe(".a { color: red; }");
    stored.themes[0].advanced.css = ".a { color: purple; }";
    localStorage.setItem(DEVICE_LIBRARY_KEY, JSON.stringify(stored));
    await useTheme.getState().syncLocalLibrary();
    expect(useTheme.getState().themes[0]?.advanced?.css).toBe(
      ".a { color: purple; }",
    );
  });

  it("creates new, predefined and duplicated themes through the editor request", async () => {
    const created = await useTheme.getState().createEditorTheme({
      kind: "new",
      name: "Criado no VS Code",
    });
    expect(created.name).toBe("Criado no VS Code");
    expect(created.origin).toBe("device");
    expect(useTheme.getState().themes.some((theme) => theme.id === created.id)).toBe(true);

    const fromBase = await useTheme.getState().createEditorTheme({
      kind: "new",
      name: "Base Azul",
      baseThemeId: "preset-nuuvia",
    });
    expect(fromBase.id).not.toBe("preset-nuuvia");
    expect(fromBase.name).toBe("Base Azul");
    expect(fromBase.origin).toBe("device");
    expect(fromBase.background).toEqual(
      BUILTIN_THEMES.find((item) => item.id === "preset-nuuvia")?.background,
    );
    expect(fromBase.palette).toEqual(
      BUILTIN_THEMES.find((item) => item.id === "preset-nuuvia")?.palette,
    );
    expect(fromBase.advanced?.css).toContain(".app-shell");

    const fromLocal = await useTheme.getState().createEditorTheme({
      kind: "new",
      name: "Cópia com base local",
      baseThemeId: created.id,
    });
    expect(fromLocal.id).not.toBe(created.id);
    expect(fromLocal.name).toBe("Cópia com base local");
    expect(fromLocal.background).toEqual(created.background);
    expect(fromLocal.palette).toEqual(created.palette);
    await expect(
      useTheme.getState().createEditorTheme({
        kind: "new",
        name: "Base inexistente",
        baseThemeId: "nao-existe",
      }),
    ).rejects.toThrow("base-not-found");

    const preset = await useTheme.getState().createEditorTheme({
      kind: "predefined",
      presetId: "preset-aero7--pink",
    });
    expect(preset.origin).toBe("device");
    expect(preset.advanced?.profile).toBe("aero7");
    expect(preset.advanced?.colorway).toBe("pink");
    expect(preset.name).toContain("Aero 7");

    const duplicate = await useTheme.getState().createEditorTheme({
      kind: "duplicate",
      sourceThemeId: created.id,
    });
    expect(duplicate.id).not.toBe(created.id);
    expect(duplicate.origin).toBe("device");
    expect(duplicate.name).toContain("Criado no VS Code");

    await expect(
      useTheme.getState().createEditorTheme({
        kind: "predefined",
        presetId: "nao-existe",
      }),
    ).rejects.toThrow("preset-not-found");
    await expect(
      useTheme.getState().createEditorTheme({
        kind: "duplicate",
        sourceThemeId: "nao-existe",
      }),
    ).rejects.toThrow("theme-not-found");
  });

  it("renames and deletes a local theme directly from the editor", async () => {
    const theme = await useTheme.getState().saveAdvancedTheme(
      { name: "Nome antigo", advanced: { css: "", motion: "fade" } },
      {},
    );
    const renamed = await useTheme.getState().renameTheme(
      theme.id,
      "Nome escolhido depois",
    );
    expect(renamed.name).toBe("Nome escolhido depois");
    expect(useTheme.getState().themes[0]?.name).toBe("Nome escolhido depois");
    const library = JSON.parse(localStorage.getItem(DEVICE_LIBRARY_KEY) ?? "{}");
    expect(library.themes?.[0]?.name).toBe("Nome escolhido depois");
    await expect(
      useTheme.getState().renameTheme(theme.id, "   "),
    ).rejects.toThrow("nameRequired");

    await useTheme.getState().deleteTheme(theme.id);
    expect(useTheme.getState().themes).toHaveLength(0);
    const afterDelete = JSON.parse(localStorage.getItem(DEVICE_LIBRARY_KEY) ?? "{}");
    expect(afterDelete.themes).toHaveLength(0);
  });

  it("keeps the preset profile and motion when duplicating a predefined theme", async () => {
    const preset = BUILTIN_THEMES.find((item) => item.id === "preset-aero7");
    expect(preset).toBeTruthy();
    const copy = await useTheme.getState().duplicateTheme("preset-aero7");
    expect(copy?.origin).toBe("device");
    expect(copy?.advanced?.profile).toBe("aero7");
    expect(copy?.advanced?.motion).toBe("lift");
    expect(copy?.advanced?.css).toContain(".app-shell");
    expect(copy?.background).toEqual(preset?.background);
    expect(copy?.palette).toEqual(preset?.palette);
  });

  it("writes an editable advanced CSS representation when duplicating a normal preset", async () => {
    const copy = await useTheme.getState().duplicateTheme("preset-nuuvia");
    expect(copy?.origin).toBe("device");
    expect(copy?.advanced?.motion).toBe("default");
    const css = copy?.advanced?.css ?? "";
    expect(css).toContain(".app-shell {");
    expect(css).toContain("--lime: var(--theme-lime);");
    expect(css).toContain(
      "background-color: var(--theme-bg-color, transparent);",
    );
    expect(css).toContain(
      "background-image: var(--theme-bg-overlay, none), var(--theme-bg-image, var(--theme-bg-gradient, none));",
    );
    expect(css).toContain("background-size: var(--theme-bg-fit, cover);");
    expect(css).toContain(
      "filter: var(--theme-bg-filter, none);",
    );
    expect(copy?.background).toEqual(
      BUILTIN_THEMES.find((item) => item.id === "preset-nuuvia")?.background,
    );
  });

  it("applies the theme palette to the whole app", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Red",
      palette: {
        ...DEFAULT_PALETTE,
        accent: "#ff0000",
        canvas: "#220000",
        panel: "#330000",
        panelSoft: "#440000",
        ink: "#fff5f5",
        muted: "#ccaaaa",
        danger: "#ff3300",
        warning: "#ffcc00",
        avatarA: "#ff0000",
      },
    });
    useTheme.getState().applyTheme(theme.id);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--lime")).toBe("#ff0000");
    expect(style.getPropertyValue("--canvas")).toBe("#220000");
    expect(style.getPropertyValue("--panel")).toBe("#330000");
    expect(style.getPropertyValue("--ink")).toBe("#fff5f5");
    expect(style.getPropertyValue("--on-accent")).toBe("#ffffff");
    // A dark accent gets a darker hover so the light text keeps contrast.
    expect(style.getPropertyValue("--lime-hover")).toBe("#e00000");
    // Presence uses its own semantic defaults; avatars still follow the accent.
    expect(style.getPropertyValue("--status-online")).toBe("#22c55e");
    expect(style.getPropertyValue("--status-offline")).toBe("#8e938e");
    expect(style.getPropertyValue("--avatar-a")).toBe("#ff0000");
  });

  it("uses the presence, avatar and bot colors from the palette", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Semantic",
      palette: {
        ...DEFAULT_PALETTE,
        online: "#1122ff",
        away: "#22cc22",
        busy: "#ff2200",
        offline: "#777777",
        avatarA: "#000001",
        avatarB: "#000002",
        avatarC: "#000003",
        avatarD: "#000004",
        bot: "#123456",
      },
    });
    useTheme.getState().applyTheme(theme.id);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--status-online")).toBe("#1122ff");
    expect(style.getPropertyValue("--status-away")).toBe("#22cc22");
    expect(style.getPropertyValue("--status-busy")).toBe("#ff2200");
    expect(style.getPropertyValue("--status-offline")).toBe("#777777");
    expect(style.getPropertyValue("--avatar-a")).toBe("#000001");
    expect(style.getPropertyValue("--avatar-b")).toBe("#000002");
    expect(style.getPropertyValue("--avatar-c")).toBe("#000003");
    expect(style.getPropertyValue("--avatar-d")).toBe("#000004");
    expect(style.getPropertyValue("--bot")).toBe("#123456");
  });

  it("uses the chat colors from the palette", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Chat",
      palette: {
        ...DEFAULT_PALETTE,
        mention: "#010203",
        link: "#040506",
        commandPrefix: "#070809",
        commandName: "#0a0b0c",
        attachment: "#0d0e0f",
        preview: "#101112",
      },
    });
    useTheme.getState().applyTheme(theme.id);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--mention")).toBe("#010203");
    expect(style.getPropertyValue("--on-mention")).toBe("#ffffff");
    expect(style.getPropertyValue("--link")).toBe("#040506");
    expect(style.getPropertyValue("--command-prefix")).toBe("#070809");
    expect(style.getPropertyValue("--command-name")).toBe("#0a0b0c");
    expect(style.getPropertyValue("--attachment")).toBe("#0d0e0f");
    expect(style.getPropertyValue("--preview")).toBe("#101112");
  });

  it("chooses the text color that contrasts with each surface", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Light and dark",
      palette: {
        ...DEFAULT_PALETTE,
        canvas: "#f4f4f4",
        panel: "#101010",
        panelSoft: "#202020",
        ink: "#ffffff",
        inkLight: "#111111",
      },
    });
    useTheme.getState().applyTheme(theme.id);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--ink")).toBe("#111111");
    expect(style.getPropertyValue("--ink-panel")).toBe("#ffffff");
    expect(style.getPropertyValue("--ink-field")).toBe("#ffffff");
  });

  it("duplicates a preset into a local theme", async () => {
    const theme = await useTheme.getState().duplicateTheme("preset-nuuvia");
    expect(theme?.name).toBe("Nuuvia copy");
    expect(theme?.origin).toBe("device");
    expect(useTheme.getState().themes).toHaveLength(1);
  });

  it("applies a selected sound pack over the theme pack", async () => {
    const pack = await useTheme.getState().saveSoundPack({
      name: "Custom",
      slots: { join: { kind: "builtin", file: "connect.wav" } },
    });
    useTheme.getState().selectSoundPack(pack.id);
    expect(sourceForSlot("join")).toEqual({
      kind: "builtin",
      file: "connect.wav",
    });
    useTheme.getState().selectSoundPack(null);
  });

  it("shares the device library with every account", async () => {
    await useTheme.getState().saveTheme({ ...baseDraft, name: "From guest" });
    const guestTheme = useTheme.getState().themes[0]!;
    useTheme.getState().applyTheme(guestTheme.id);

    await useTheme.getState().setOwner("user-a");
    expect(useTheme.getState().themes.map((theme) => theme.name)).toEqual([
      "From guest",
    ]);
    expect(useTheme.getState().activeId).toBe("preset-vertice");
    await useTheme.getState().saveTheme({ ...baseDraft, name: "Only A" });

    await useTheme.getState().setOwner("user-b");
    expect(
      useTheme.getState().themes.map((theme) => theme.name).sort(),
    ).toEqual(["From guest", "Only A"]);
    await useTheme.getState().saveTheme({ ...baseDraft, name: "Only B" });

    await useTheme.getState().setOwner("user-a");
    expect(
      useTheme.getState().themes.map((theme) => theme.name).sort(),
    ).toEqual(["From guest", "Only A", "Only B"]);
  });


  it("migrates old per-account themes to the shared device library", async () => {
    localStorage.clear();
    const oldTheme = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
      id,
      name,
      origin: "device",
      background: { kind: "solid", color: "#001122" },
      overlay: 0,
      blur: 0,
      fit: "cover",
      position: "center",
      palette: DEFAULT_PALETTE,
      soundOverrides: {},
      ...extra,
    });
    const state = (
      activeId: string,
      themes: unknown[],
      packs: unknown[] = [],
    ) =>
      JSON.stringify({
        version: 1,
        activeId,
        themes,
        packs,
        selectedPackId: null,
        dismissedForced: [],
        baselineId: null,
        forced: null,
        pendingDeletes: [],
      });
    localStorage.setItem(
      themeStorageKey(null),
      state("guest-theme", [oldTheme("guest-theme", "From guest")]),
    );
    localStorage.setItem(
      themeStorageKey("user-a"),
      state(
        "remote-theme",
        [
          oldTheme("user-theme", "Only A"),
          oldTheme("uploaded", "Uploaded", {
            sync: {
              state: "synced",
              remoteId: "remote-uploaded",
              serverUrl: "http://local",
            },
          }),
          oldTheme("remote-theme", "Remote", {
            origin: "account",
            sync: { state: "downloaded", remoteId: "remote-theme" },
          }),
        ],
      ),
    );
    useTheme.setState({
      ready: false,
      themes: [],
      packs: [],
      accountThemes: [],
      serverThemes: [],
      serverPacks: [],
      serverUrl: null,
      serverCache: {},
      activeId: "preset-vertice",
      selectedPackId: null,
      dismissedForced: [],
      baselineId: null,
      forced: null,
      pendingDeletes: [],
      accountLinks: {},
      ownerId: null,
      scope: "local",
      accountBusy: false,
      accountError: null,
    });
    await useTheme.getState().load();

    expect(
      useTheme.getState().themes.map((theme) => theme.name).sort(),
    ).toEqual(["From guest", "Only A", "Uploaded"]);
    expect(useTheme.getState().themes.every((theme) => !theme.sync)).toBe(true);
    expect(useTheme.getState().activeId).toBe("guest-theme");

    await useTheme.getState().setOwner("user-a");
    expect(
      useTheme.getState().themes.map((theme) => theme.name).sort(),
    ).toEqual(["From guest", "Only A", "Uploaded"]);
    expect(useTheme.getState().accountThemes.map((theme) => theme.name)).toEqual([
      "Remote",
    ]);
    expect(useTheme.getState().accountLinks.uploaded?.remoteId).toBe(
      "remote-uploaded",
    );
    expect(useTheme.getState().activeId).toBe("remote-theme");
    // The old keys are kept as a backup during the migration window.
    expect(localStorage.getItem(themeStorageKey("user-a"))).not.toBeNull();
  });


  it("keeps account themes separate from the device library", async () => {
    session.token = "token";
    useCall.setState({ profile: { id: "user-a" } as never });
    await useTheme.getState().setOwner("user-a");
    const remote = {
      id: "remote-1",
      name: "Remote",
      origin: "account",
      background: { kind: "solid", color: "#112233" },
      overlay: 0,
      blur: 0,
      fit: "cover",
      position: "center",
      palette: DEFAULT_PALETTE,
      soundOverrides: {},
      sync: { state: "synced", remoteId: "remote-1", version: 1 },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ themes: [remote] }),
      })),
    );
    await useTheme.getState().syncAccount();
    expect(useTheme.getState().themes).toEqual([]);
    expect(useTheme.getState().accountThemes.map((theme) => theme.name)).toEqual([
      "Remote",
    ]);
    vi.unstubAllGlobals();
  });

  it("uploads a copy without marking the shared local theme as account-owned", async () => {
    session.token = "token";
    useCall.setState({ profile: { id: "user-a" } as never });
    await useTheme.getState().setOwner("user-a");
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Local",
    });
    const remote = {
      id: "remote-local",
      name: "Local",
      origin: "account",
      background: { kind: "solid", color: "#123456" },
      overlay: 20,
      blur: 2,
      fit: "cover",
      position: "center",
      palette: DEFAULT_PALETTE,
      soundOverrides: {},
      sync: { state: "synced", remoteId: "remote-local", version: 1 },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ theme: remote }),
      })),
    );
    await useTheme.getState().uploadTheme(theme.id);
    expect(useTheme.getState().themes[0]?.sync).toBeUndefined();
    expect(useTheme.getState().accountLinks[theme.id]?.remoteId).toBe(
      "remote-local",
    );
    expect(useTheme.getState().accountThemes[0]?.id).toBe("remote-local");
    vi.unstubAllGlobals();
  });

  it("keeps the wallpaper and sounds when moving a theme to the account", async () => {
    session.token = "token";
    useCall.setState({ profile: { id: "user-a" } as never });
    await useTheme.getState().setOwner("user-a");
    const theme = await useTheme.getState().saveTheme(
      { ...baseDraft, backgroundKind: "media", name: "Wallpaper" },
      {
        background: new File([new Uint8Array([1, 2, 3, 4])], "wall.png", {
          type: "image/png",
        }),
        sounds: {
          join: new File([new Uint8Array([5, 6, 7])], "join.mp3", {
            type: "audio/mpeg",
          }),
        },
      },
    );
    const remote = {
      id: "remote-wall",
      name: "Wallpaper",
      origin: "account",
      // The create response names the media type but not the uploaded file.
      background: { kind: "media" as const, mime: "image/png" },
      overlay: 20,
      blur: 2,
      fit: "cover" as const,
      position: "center",
      palette: DEFAULT_PALETTE,
      soundOverrides: {},
      sync: { state: "synced" as const, remoteId: "remote-wall", version: 1 },
    };
    const assetUploads: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const parsed = new URL(url);
        if (parsed.pathname.endsWith("/asset")) {
          assetUploads.push(parsed.search);
          const kind = parsed.searchParams.get("kind");
          return {
            ok: true,
            status: 201,
            json: async () => ({
              asset: {
                id: `asset-${kind}`,
                url: `${parsed.origin}${parsed.pathname}/asset-${kind}`,
                mime: kind === "background" ? "image/png" : "audio/mpeg",
                size: kind === "background" ? 4 : 3,
              },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ theme: remote }),
        };
      }),
    );

    await useTheme.getState().moveThemeToAccount(theme.id);

    expect(useTheme.getState().themes).toEqual([]);
    expect(assetUploads.sort()).toEqual([
      "?kind=background",
      "?kind=sound&slot=join",
    ]);
    const account = useTheme.getState().accountThemes[0];
    expect(account?.background.kind).toBe("media");
    if (account?.background.kind !== "media") throw new Error("no background");
    expect(account.background.assetId).toMatch(/^account-cache:/);
    const cachedBackground = await readThemeAsset(account.background.assetId!);
    expect(
      [...new Uint8Array(await cachedBackground!.blob.arrayBuffer())],
    ).toEqual([1, 2, 3, 4]);
    const join = account.soundOverrides?.join;
    expect(join?.kind).toBe("asset");
    if (join?.kind !== "asset") throw new Error("no sound");
    expect(join.assetId).toMatch(/^account-cache:/);
    const cachedSound = await readThemeAsset(join.assetId);
    expect([...new Uint8Array(await cachedSound!.blob.arrayBuffer())]).toEqual([
      5, 6, 7,
    ]);
    vi.unstubAllGlobals();
  });

  it("copies an account theme to the device without removing it from the account", async () => {
    const accountTheme = {
      id: "remote-copy",
      name: "Remote copy",
      origin: "account" as const,
      background: { kind: "solid" as const, color: "#112233" },
      overlay: 0,
      blur: 0,
      fit: "cover" as const,
      position: "center",
      palette: DEFAULT_PALETTE,
      soundOverrides: {},
      sync: { state: "downloaded" as const, remoteId: "remote-copy" },
    };
    useTheme.setState({ accountThemes: [accountTheme] });
    const copied = await useTheme.getState().copyAccountThemeToDevice(accountTheme.id);
    expect(copied?.origin).toBe("device");
    expect(useTheme.getState().themes).toHaveLength(1);
    expect(useTheme.getState().accountThemes).toHaveLength(1);
  });

  it("removes an account theme without touching the local library", async () => {
    session.token = "token";
    useCall.setState({ profile: { id: "user-a" } as never });
    await useTheme.getState().setOwner("user-a");
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Local",
    });
    useTheme.setState({
      accountLinks: {
        [theme.id]: {
          localId: theme.id,
          remoteId: "remote-remove",
          serverUrl: "http://localhost",
          state: "synced",
        },
      },
      accountThemes: [
        {
          id: "remote-remove",
          name: "Remote",
          origin: "account",
          background: { kind: "solid", color: "#112233" },
          overlay: 0,
          blur: 0,
          fit: "cover",
          position: "center",
          soundOverrides: {},
          sync: { state: "downloaded", remoteId: "remote-remove" },
        },
      ],
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ removed: true }),
      })),
    );
    await useTheme.getState().removeThemeFromAccount(theme.id);
    expect(useTheme.getState().themes.map((item) => item.name)).toEqual([
      "Local",
    ]);
    expect(useTheme.getState().accountThemes).toEqual([]);
    expect(useTheme.getState().accountLinks[theme.id]).toBeUndefined();
    vi.unstubAllGlobals();
  });


  it("migrates legacy device assets to the local library", async () => {
    localStorage.clear();
    const assetId = await saveLegacyAsset(
      new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      { name: "legacy.png", mime: "image/png" },
    );
    localStorage.setItem(
      themeStorageKey(null),
      JSON.stringify({
        version: 1,
        activeId: "legacy",
        themes: [
          {
            id: "legacy",
            name: "Legacy",
            origin: "device",
            background: { kind: "media", assetId, mime: "image/png" },
            overlay: 0,
            blur: 0,
            fit: "cover",
            position: "center",
            soundOverrides: {},
          },
        ],
        packs: [],
        selectedPackId: null,
        dismissedForced: [],
        baselineId: null,
        forced: null,
      }),
    );
    useTheme.setState({
      ready: false,
      themes: [],
      packs: [],
      accountThemes: [],
      serverThemes: [],
      serverPacks: [],
      serverUrl: null,
      serverCache: {},
      activeId: "preset-vertice",
      selectedPackId: null,
      dismissedForced: [],
      baselineId: null,
      forced: null,
      pendingDeletes: [],
      accountLinks: {},
      ownerId: null,
      scope: "local",
      accountBusy: false,
      accountError: null,
    });
    await useTheme.getState().load();
    const migrated = useTheme.getState().themes.find(
      (item) => item.name === "Legacy",
    );
    const migratedId =
      migrated?.background.kind === "media"
        ? migrated.background.assetId
        : undefined;
    expect(migratedId).toBeTruthy();
    expect(migratedId).not.toBe(assetId);
    const asset = await readThemeAsset(migratedId!);
    expect(asset?.mime).toBe("image/png");
    expect(asset?.blob.size).toBe(3);
  });

  it("keeps a separate cache for each server address", async () => {
    const response = (id: string, name: string, accent: string) => ({
      ok: true,
      json: async () => ({
        version: 1,
        forced: null,
        themes: [
          {
            id,
            name,
            origin: "server-event",
            background: { kind: "solid", color: "#001122" },
            overlay: 0,
            blur: 0,
            fit: "cover",
            position: "center",
            palette: { accent },
          },
        ],
        packs: [],
      }),
    });
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).startsWith("http://a.test")) return response("a", "A", "#aa0000");
      if (String(url).startsWith("http://b.test")) return response("b", "B", "#00bb00");
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", fetchMock);

    await useTheme.getState().loadServerThemes("http://a.test");
    useTheme.getState().applyTheme("a");
    await useTheme.getState().loadServerThemes("http://b.test");
    useTheme.getState().applyTheme("b");
    expect(document.documentElement.style.getPropertyValue("--lime")).toBe(
      "#00bb00",
    );

    // Returning to A offline uses A's own cache, never B's theme.
    fetchMock.mockRejectedValue(new Error("offline"));
    await useTheme.getState().loadServerThemes("http://a.test");
    expect(useTheme.getState().serverThemes.map((theme) => theme.id)).toEqual([
      "a",
    ]);
    expect(Object.keys(useTheme.getState().serverCache).sort()).toEqual([
      "http://a.test",
      "http://b.test",
    ]);
    vi.unstubAllGlobals();
  });

  it("keeps the local theme when the embedded server changes port", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: null,
          themes: [
            {
              id: "local-blue",
              name: "Local blue",
              origin: "local-host",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              palette: { accent: "#1234ff" },
            },
          ],
          packs: [],
        }),
      })),
    );
    await useTheme.getState().loadServerThemes("http://127.0.0.1:8080");
    useTheme.getState().applyTheme("local-blue");

    // The embedded server moved to another port and is still answering: the
    // selected theme must survive the address change.
    await useTheme.getState().loadServerThemes("http://127.0.0.1:8081");
    expect(useTheme.getState().activeId).toBe("local-blue");
    expect(useTheme.getState().serverThemes.map((theme) => theme.id)).toEqual([
      "local-blue",
    ]);
    expect(document.documentElement.style.getPropertyValue("--lime")).toBe(
      "#1234ff",
    );

    // Offline on the new port: the same-host themes stay selected.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await useTheme.getState().loadServerThemes("http://127.0.0.1:8082");
    expect(useTheme.getState().activeId).toBe("local-blue");
    vi.unstubAllGlobals();
  });

  it("shares the server theme cache with every local account", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: null,
          themes: [
            {
              id: "shared",
              name: "Shared",
              origin: "server-event",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              palette: { accent: "#00f0ff" },
            },
          ],
          packs: [],
        }),
      })),
    );
    await useTheme.getState().setOwner("user-a");
    await useTheme.getState().loadServerThemes("http://shared.test");
    expect(useTheme.getState().serverCache["http://shared.test"]).toBeTruthy();

    // Another account on the same computer sees the same device cache.
    await useTheme.getState().setOwner("user-b");
    expect(Object.keys(useTheme.getState().serverCache)).toContain(
      "http://shared.test",
    );

    // Even offline, the shared cache feeds the server tab for user B.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await useTheme.getState().loadServerThemes("http://shared.test");
    expect(useTheme.getState().serverThemes.map((theme) => theme.id)).toEqual([
      "shared",
    ]);
    vi.unstubAllGlobals();
  });

  it("keeps a manually selected server theme after a restart", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: null,
          themes: [
            {
              id: "server-blue",
              name: "Server blue",
              origin: "server-event",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              palette: { accent: "#00f0ff", canvas: "#001122" },
            },
          ],
          packs: [],
        }),
      })),
    );
    await useTheme.getState().loadServerThemes("http://server.test");
    useTheme.getState().applyTheme("server-blue");

    // Simulate closing and opening the app: memory is empty, localStorage is not.
    useTheme.setState({
      themes: [],
      packs: [],
      accountThemes: [],
      scope: "local",
      accountLinks: {},
      serverThemes: [],
      serverPacks: [],
      serverUrl: null,
      activeId: "preset-vertice",
      forced: null,
      baselineId: null,
    });
    await useTheme.getState().load();

    expect(useTheme.getState().activeId).toBe("server-blue");
    expect(useTheme.getState().serverThemes).toHaveLength(1);
    expect(document.documentElement.style.getPropertyValue("--lime")).toBe(
      "#00f0ff",
    );
    vi.unstubAllGlobals();
  });

  it("applies a forced event theme and restores the baseline on leave", async () => {
    const local = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Mine",
    });
    useTheme.getState().applyTheme(local.id);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: "winter",
          themes: [
            {
              id: "winter",
              name: "Winter",
              origin: "server-event",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              forced: true,
            },
          ],
          packs: [],
        }),
      })),
    );

    await useTheme.getState().loadServerThemes("http://server.test");
    expect(useTheme.getState().activeId).toBe("winter");
    expect(useTheme.getState().forced?.baselineId).toBe(local.id);

    useTheme.getState().dismissForced();
    expect(useTheme.getState().activeId).toBe(local.id);
    expect(useTheme.getState().forced).toBeNull();

    await useTheme.getState().loadServerThemes("http://server.test");
    expect(useTheme.getState().activeId).toBe(local.id);

    useTheme.getState().leaveServer();
    expect(useTheme.getState().activeId).toBe(local.id);
    vi.unstubAllGlobals();
  });

  it("forces the server theme again only when its revision changes", async () => {
    const local = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Mine",
    });
    useTheme.getState().applyTheme(local.id);
    let revision = 1;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: "winter",
          themes: [
            {
              id: "winter",
              name: "Winter",
              revision,
              origin: "server-event",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              palette: { accent: revision === 1 ? "#111111" : "#222222" },
              forced: true,
            },
          ],
          packs: [],
        }),
      })),
    );

    await useTheme.getState().loadServerThemes("http://server.test");
    expect(useTheme.getState().activeId).toBe("winter");
    expect(useTheme.getState().forced?.revision).toBe(1);

    useTheme.getState().dismissForced();
    expect(useTheme.getState().activeId).toBe(local.id);

    // Same revision: the refusal still applies.
    await useTheme.getState().loadServerThemes("http://server.test");
    expect(useTheme.getState().activeId).toBe(local.id);

    // The admin changed the theme: a new revision can force it again.
    revision = 2;
    await useTheme.getState().loadServerThemes("http://server.test");
    expect(useTheme.getState().activeId).toBe("winter");
    expect(useTheme.getState().forced?.revision).toBe(2);
    vi.unstubAllGlobals();
  });
});
