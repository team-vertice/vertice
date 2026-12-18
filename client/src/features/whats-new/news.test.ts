import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compareVersions,
  fallbackWhatsNew,
  fetchWhatsNew,
  releaseForVersion,
  releaseItems,
  shouldAutoShowWhatsNew,
} from "./news";

function mockFetch(
  handler: (url: string) => unknown | string | undefined,
) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url =
      typeof input === "string"
        ? input
        : String((input as Request).url ?? input);
    const value = handler(url);
    if (value === undefined) return { ok: false, status: 404 } as Response;
    if (typeof value === "string")
      return { ok: true, status: 200, text: async () => value } as Response;
    return { ok: true, status: 200, json: async () => value } as Response;
  });
}

const INFO_2150 = `version: 2.15.0
pt:
  - Novidade humana 2.15.0
en:
  - Human news 2.15.0
`;

const INFO_2143 = `version: 2.14.3
pt:
  - Novidade humana 2.14.3
`;

describe("what's new release selection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("picks the newest bundled release not ahead of the installed version", () => {
    expect(releaseForVersion("2.15.7")?.version).toBe("2.15.7");
    expect(releaseForVersion("2.15.6")?.version).toBe("2.15.6");
    expect(releaseForVersion("2.15.5")?.version).toBe("2.15.5");
    expect(releaseForVersion("2.15.4")?.version).toBe("2.15.4");
    expect(releaseForVersion("2.15.3")?.version).toBe("2.15.3");
    expect(releaseForVersion("2.15.2")?.version).toBe("2.15.2");
    expect(releaseForVersion("2.15.1")?.version).toBe("2.15.1");
    expect(releaseForVersion("2.14.3")).toBeNull();
  });

  it("auto-opens only when the major or minor version changes", () => {
    expect(shouldAutoShowWhatsNew("2.15.0", "2.14.3")).toBe(true);
    expect(shouldAutoShowWhatsNew("3.0.0", "2.14.3")).toBe(true);
    expect(shouldAutoShowWhatsNew("2.14.4", "2.14.3")).toBe(false);
    expect(shouldAutoShowWhatsNew("2.14.3", "2.14.3")).toBe(false);
    expect(shouldAutoShowWhatsNew("2.14.3", "2.15.0")).toBe(false);
    expect(shouldAutoShowWhatsNew("2.14.3", null)).toBe(true);
  });

  it("compares semantic version numbers", () => {
    expect(compareVersions("2.15.0", "2.14.9")).toBeGreaterThan(0);
    expect(compareVersions("2.14.3", "2.14.3")).toBe(0);
    expect(compareVersions("2.14.0", "2.14.3")).toBeLessThan(0);
  });

  it("localizes the fallback items and falls back to Portuguese", () => {
    const release = releaseForVersion("2.15.2");
    expect(release).not.toBeNull();
    if (!release) return;
    expect(releaseItems(release, "en")[0]).toMatch(/original name/i);
    expect(releaseItems(release, "fr")).toEqual(release.items.pt);
  });

  it("uses info-release.yml assets and never the technical release body", async () => {
    const releases = [
      {
        tag_name: "v2.15.0",
        name: "Vértice 2.15.0",
        body: "- TEXTO TECNICO 2.15.0",
        published_at: "2026-12-14T12:00:00Z",
        assets: [
          {
            name: "info-release.yml",
            browser_download_url: "https://example.test/info-2.15.0.yml",
          },
        ],
      },
      {
        tag_name: "v2.14.3",
        name: "Vértice 2.14.3",
        body: "- TEXTO TECNICO 2.14.3",
        published_at: "2026-12-13T12:00:00Z",
        assets: [
          {
            name: "info-release.yml",
            browser_download_url: "https://example.test/info-2.14.3.yml",
          },
        ],
      },
      {
        tag_name: "v2.14.1",
        name: "Vértice 2.14.1",
        body: "- TEXTO TECNICO 2.14.1",
        published_at: "2026-11-01T12:00:00Z",
        assets: [],
      },
    ];
    mockFetch((url) => {
      if (url.includes("/releases?per_page=")) return releases;
      if (url.endsWith("info-2.15.0.yml")) return INFO_2150;
      if (url.endsWith("info-2.14.3.yml")) return INFO_2143;
      return undefined;
    });

    const data = await fetchWhatsNew("2.15.0", "pt");
    expect(data.current?.sections[0]?.items).toEqual([
      "Novidade humana 2.15.0",
    ]);
    expect(JSON.stringify(data)).not.toContain("TEXTO TECNICO");
    expect(data.previous.map((entry) => entry.version)).toEqual([
      "2.14.3",
      "2.14.1",
    ]);
    expect(data.previous[0]?.sections[0]?.items).toEqual([
      "Novidade humana 2.14.3",
    ]);
    expect(data.previous[1]?.sections).toEqual([]);
  });

  it("ignores an info-release.yml whose version does not match", async () => {
    mockFetch((url) => {
      if (url.includes("/releases?per_page="))
        return [
          {
            tag_name: "v2.15.0",
            body: "- TEXTO TECNICO",
            assets: [
              {
                name: "info-release.yml",
                browser_download_url: "https://example.test/wrong.yml",
              },
            ],
          },
        ];
      if (url.endsWith("wrong.yml"))
        return "version: 2.13.0\npt:\n  - Errada\n";
      return undefined;
    });
    const data = await fetchWhatsNew("2.15.0", "pt");
    expect(data.current?.sections[0]?.items.join(" ")).toMatch(/tela inicial/i);
    expect(JSON.stringify(data)).not.toContain("TEXTO TECNICO");
    expect(JSON.stringify(data)).not.toContain("Errada");
  });

  it("uses the connected server release feed instead of the GitHub API", async () => {
    const calls: string[] = [];
    mockFetch((url) => {
      calls.push(url);
      if (url === "/api/releases")
        return {
          releases: [
            {
              tag_name: "v2.15.4",
              name: "Vértice v2.15.4",
              published_at: "2026-12-17T16:06:29Z",
              html_url: "https://example.test/v2.15.4",
              info_release: `version: 2.15.4\npt:\n  - Nota vinda do servidor\n`,
            },
          ],
        };
      return undefined;
    });
    const data = await fetchWhatsNew("2.15.4", "pt");
    expect(data.current?.version).toBe("2.15.4");
    expect(data.current?.sections[0]?.items).toEqual([
      "Nota vinda do servidor",
    ]);
    expect(calls).toEqual(["/api/releases"]);
  });

  it("falls back to the bundled notes when GitHub is unavailable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const data = await fetchWhatsNew("2.15.2", "pt");
    expect(data.current?.version).toBe("2.15.2");
    expect(data.current?.sections[0]?.items.length).toBeGreaterThan(0);
    expect(fallbackWhatsNew("2.15.2", "pt").current?.version).toBe("2.15.2");
    expect(fallbackWhatsNew("2.15.3", "pt").current?.version).toBe("2.15.3");
    expect(fallbackWhatsNew("2.15.4", "pt").current?.version).toBe("2.15.4");
  });

  it("keeps the installed version even when its bundled notes are missing", () => {
    const data = fallbackWhatsNew("2.15.99", "pt");
    expect(data.current?.version).toBe("2.15.99");
    expect(data.current?.sections).toEqual([]);
    expect(data.previous.map((entry) => entry.version)).toEqual([
      "2.15.7",
      "2.15.6",
      "2.15.5",
      "2.15.4",
      "2.15.3",
      "2.15.2",
      "2.15.1",
      "2.15.0",
    ]);
  });
});
