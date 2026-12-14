import { describe, expect, it } from "vitest";
import { parseReleaseInfo, releaseInfoItems } from "@shared/release-info.js";

describe("info-release.yml parser", () => {
  it("parses version and bullet lists per language", () => {
    const info = parseReleaseInfo(`
# comentário
version: "2.15.0"

pt:
  - Tela inicial editável
  - "VPN: vários servidores, senha opcional"

en:
  - Editable home screen

es:
  - Pantalla inicial editable
`);
    expect(info.version).toBe("2.15.0");
    expect(releaseInfoItems(info, "pt")).toEqual([
      "Tela inicial editável",
      "VPN: vários servidores, senha opcional",
    ]);
    expect(releaseInfoItems(info, "en-US")).toEqual(["Editable home screen"]);
    expect(releaseInfoItems(info, "es")).toEqual(["Pantalla inicial editable"]);
  });

  it("falls back to Portuguese and ignores comments/blank lines", () => {
    const info = parseReleaseInfo(`
version: v2.15.0
pt:
  # comentário
  - Única frase
`);
    expect(info.version).toBe("2.15.0");
    expect(releaseInfoItems(info, "en")).toEqual(["Única frase"]);
    expect(releaseInfoItems(null, "pt")).toEqual([]);
  });
});
