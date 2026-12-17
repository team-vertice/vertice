import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOfficialCatalog } from "./official";

const runtime = globalThis as typeof globalThis & {
  __VERTICE_OFFICIAL_THEMES_URL__?: string;
};

describe("official theme catalog", () => {
  afterEach(() => {
    delete runtime.__VERTICE_OFFICIAL_THEMES_URL__;
    vi.unstubAllGlobals();
  });

  it("loads the official server catalog and resolves media against it", async () => {
    runtime.__VERTICE_OFFICIAL_THEMES_URL__ = "https://oficial.test/";
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        version: 1,
        revision: 2,
        themes: [
          {
            id: "server-theme",
            name: "Natal",
            origin: "server-event",
            background: {
              kind: "media",
              url: "/themes/server-theme/background",
              mime: "image/gif",
            },
            overlay: 0,
            blur: 0,
            fit: "cover",
            position: "center",
            soundOverrides: {
              join: { kind: "url", url: "/themes/server-theme/join" },
            },
          },
        ],
        packs: [
          {
            id: "server-pack",
            name: "Pack",
            origin: "server",
            slots: {
              join: { kind: "url", url: "/themes/server-pack/join" },
            },
          },
        ],
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const catalog = await fetchOfficialCatalog();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://oficial.test/api/themes/official",
      expect.objectContaining({
        headers: { Accept: "application/json" },
      }),
    );
    expect(catalog.themes[0]).toMatchObject({
      origin: "official",
      background: {
        kind: "media",
        url: "https://oficial.test/themes/server-theme/background",
        mime: "image/gif",
      },
      soundOverrides: {
        join: {
          kind: "url",
          url: "https://oficial.test/themes/server-theme/join",
        },
      },
    });
    expect(catalog.packs[0]).toMatchObject({
      origin: "official",
      slots: {
        join: {
          kind: "url",
          url: "https://oficial.test/themes/server-pack/join",
        },
      },
    });
  });

  it("keeps absolute asset URLs unchanged", async () => {
    runtime.__VERTICE_OFFICIAL_THEMES_URL__ = "https://oficial.test";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          revision: 1,
          themes: [
            {
              id: "t",
              name: "T",
              origin: "official",
              background: {
                kind: "media",
                url: "https://cdn.test/bg.webp",
                mime: "image/webp",
              },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
            },
          ],
          packs: [],
        }),
      })),
    );
    const catalog = await fetchOfficialCatalog();
    expect(catalog.themes[0]?.background).toEqual({
      kind: "media",
      url: "https://cdn.test/bg.webp",
      mime: "image/webp",
    });
  });
});
