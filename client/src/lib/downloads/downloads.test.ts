import { describe, expect, it } from "vitest";
import {
  atualizacaoAndroidMaisNova,
  escolhaInicial,
  sistemaDoNavegador,
  versaoMaisNova,
  type LinkDeDownload,
} from "./downloads";

const link = (
  id: string,
  sistema: LinkDeDownload["sistema"],
  versao?: string,
): LinkDeDownload => ({
  id,
  sistema,
  rotulo: id,
  versao,
  url: `https://exemplo.com/${id}`,
});
const all = [link("windows", "windows"), link("linux-deb", "linux"), link("linux-appimage", "linux"), link("macos", "macos")];

describe("sistema do navegador", () => {
  it("recognizes desktop; cell phone and tablet do not have an app to download", () => {
    expect(sistemaDoNavegador("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140")).toBe("windows");
    expect(sistemaDoNavegador("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605")).toBe("macos");
    expect(sistemaDoNavegador("Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Firefox/130")).toBe("linux");
    expect(sistemaDoNavegador("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/140 Mobile")).toBe("android");
    expect(sistemaDoNavegador("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari")).toBeNull();
    expect(sistemaDoNavegador("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari")).toBeNull();
    expect(sistemaDoNavegador("algo desconhecido")).toBeNull();
  });
});

describe("option already chosen when opening", () => {
  it("is that of the person's system; on Linux, the first (.deb)", () => {
    expect(escolhaInicial(all, "windows")?.id).toBe("windows");
    expect(escolhaInicial(all, "macos")?.id).toBe("macos");
    expect(escolhaInicial(all, "linux")?.id).toBe("linux-deb");
  });

  it("no link to her system, falls to the first available; without any, nothing", () => {
    expect(escolhaInicial([link("windows", "windows")], "linux")?.id).toBe("windows");
    expect(escolhaInicial([], "linux")).toBeNull();
  });
});

describe("newest version", () => {
  it("compares number to number, not text", () => {
    expect(versaoMaisNova("1.10.0", "1.9.9")).toBe(true);
    expect(versaoMaisNova("1.5.0", "1.4.3")).toBe(true);
    expect(versaoMaisNova("1.4.3", "1.4.3")).toBe(false);
    expect(versaoMaisNova("1.4.2", "1.4.3")).toBe(false);
    expect(versaoMaisNova("2.0.0", "1.99.99")).toBe(true);
    expect(versaoMaisNova("1.5.0-beta.1", "1.4.9")).toBe(true);
    expect(versaoMaisNova("lixo", "1.0.0")).toBe(false);
  });
});

describe("Android update from the catalogue", () => {
  it("chooses the newest Android APK above the installed version", () => {
    const links = [
      link("android-old", "android", "2.6.0"),
      link("android-new", "android", "2.8.0"),
      link("windows", "windows", "9.0.0"),
    ];
    expect(atualizacaoAndroidMaisNova(links, "2.7.0")?.id).toBe("android-new");
  });

  it("does not offer the same or an older version, and ignores other systems", () => {
    expect(
      atualizacaoAndroidMaisNova([link("android", "android", "2.7.0")], "2.7.0"),
    ).toBeNull();
    expect(
      atualizacaoAndroidMaisNova([link("android", "android", "2.6.0")], "2.7.0"),
    ).toBeNull();
    expect(
      atualizacaoAndroidMaisNova([link("windows", "windows", "9.0.0")], "2.7.0"),
    ).toBeNull();
  });
});
