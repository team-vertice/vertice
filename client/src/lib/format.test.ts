import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n";
import { formatarHorario, formatarTamanho, iniciais } from "./format";

describe("iniciais do avatar", () => {
  it("uses the first letter of each word", () => {
    expect(iniciais("maria clara")).toBe("MC");
  });

  it("for a maximum of two letters", () => {
    expect(iniciais("ana beatriz costa")).toBe("AB");
  });

  it("a name without spaces yields just one letter", () => {
    expect(iniciais("marianadossantosxy")).toBe("M");
  });

  it("does not break with empty name", () => {
    expect(iniciais("")).toBe("");
  });
});

describe("file size", () => {
  it("choose the unit that fits", () => {
    expect(formatarTamanho(512)).toBe("512 B");
    expect(formatarTamanho(1536)).toBe("1,5 KB");
    expect(formatarTamanho(25 * 1024 * 1024)).toBe("25 MB");
  });
});

describe("message time", () => {
  const now = new Date(2026, 9, 14, 15, 30).getTime();
  it("today only shows the time", () => {
    expect(formatarHorario(new Date(2026, 9, 14, 9, 5).getTime(), now)).toBe("09:05");
  });
  it("another day shows the date together", () => {
    expect(formatarHorario(new Date(2026, 9, 2, 21, 0).getTime(), now)).toBe("02/10 21:00");
  });
  it("follows the interface language", async () => {
    await i18n.changeLanguage("en");
    expect(formatarTamanho(1536)).toBe("1.5 KB");
    expect(formatarHorario(new Date(2026, 9, 2, 21, 0).getTime(), now)).toBe(
      "10/02 21:00",
    );
  });
});
