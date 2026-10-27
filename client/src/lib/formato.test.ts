import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n";
import { formatarHorario, formatarTamanho, iniciais } from "./formato";

describe("iniciais do avatar", () => {
  it("usa a primeira letra de cada palavra", () => {
    expect(iniciais("maria clara")).toBe("MC");
  });

  it("para no máximo em duas letras", () => {
    expect(iniciais("ana beatriz costa")).toBe("AB");
  });

  it("um nome sem espaços rende uma letra só", () => {
    expect(iniciais("marianadossantosxy")).toBe("M");
  });

  it("não quebra com nome vazio", () => {
    expect(iniciais("")).toBe("");
  });
});

describe("tamanho de arquivo", () => {
  it("escolhe a unidade que cabe", () => {
    expect(formatarTamanho(512)).toBe("512 B");
    expect(formatarTamanho(1536)).toBe("1,5 KB");
    expect(formatarTamanho(25 * 1024 * 1024)).toBe("25 MB");
  });
});

describe("horário da mensagem", () => {
  const agora = new Date(2026, 9, 14, 15, 30).getTime();
  it("hoje mostra só a hora", () => {
    expect(formatarHorario(new Date(2026, 9, 14, 9, 5).getTime(), agora)).toBe("09:05");
  });
  it("outro dia mostra a data junto", () => {
    expect(formatarHorario(new Date(2026, 9, 2, 21, 0).getTime(), agora)).toBe("02/10 21:00");
  });
  it("segue o idioma da interface", async () => {
    await i18n.changeLanguage("en");
    expect(formatarTamanho(1536)).toBe("1.5 KB");
    expect(formatarHorario(new Date(2026, 9, 2, 21, 0).getTime(), agora)).toBe(
      "10/02 21:00",
    );
  });
});
