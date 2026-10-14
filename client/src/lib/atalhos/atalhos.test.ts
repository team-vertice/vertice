import { describe, expect, it } from "vitest";
import { atalhoDoEvento, formatarAtalho, problemaDoAtalho } from "./atalhos";

const tecla = (code: string, mods: Partial<KeyboardEvent> = {}) =>
  ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods }) as KeyboardEvent;

describe("atalho a partir do teclado", () => {
  it("monta a combinação no formato do Electron, pela tecla física", () => {
    expect(atalhoDoEvento(tecla("KeyM", { ctrlKey: true, shiftKey: true }))).toBe("Ctrl+Shift+M");
    expect(atalhoDoEvento(tecla("Digit3", { altKey: true }))).toBe("Alt+3");
    expect(atalhoDoEvento(tecla("F8"))).toBe("F8");
    expect(atalhoDoEvento(tecla("ArrowUp", { metaKey: true }))).toBe("Super+Up");
    expect(atalhoDoEvento(tecla("Numpad5", { ctrlKey: true }))).toBe("Ctrl+num5");
  });

  it("só um modificador ainda não é atalho: a pessoa está montando", () => {
    expect(atalhoDoEvento(tecla("ShiftLeft", { shiftKey: true }))).toBeNull();
    expect(atalhoDoEvento(tecla("ControlRight", { ctrlKey: true }))).toBeNull();
  });

  it("tecla sem equivalente no Electron não vira atalho", () => {
    expect(atalhoDoEvento(tecla("IntlBackslash", { ctrlKey: true }))).toBeNull();
  });
});

describe("validação", () => {
  it("tecla comum sozinha seria roubada do sistema inteiro", () => {
    expect(problemaDoAtalho("M")).toMatch(/Ctrl, Alt, Shift/);
    expect(problemaDoAtalho("Shift+M")).toBeNull();
    expect(problemaDoAtalho("F9")).toBeNull();
  });
});

describe("exibição", () => {
  it("separa as teclas para leitura", () => {
    expect(formatarAtalho("Ctrl+Shift+M")).toBe("Ctrl + Shift + M");
    expect(formatarAtalho(null)).toBe("sem atalho");
  });
});
