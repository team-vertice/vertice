import { describe, expect, it } from "vitest";
import { atalhoDoEvento, formatarAtalho, problemaDoAtalho } from "./shortcuts";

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

  it("aceita teclas sozinhas, símbolos, navegação e teclado numérico", () => {
    expect(atalhoDoEvento(tecla("KeyM"))).toBe("M");
    expect(atalhoDoEvento(tecla("Escape"))).toBe("Esc");
    expect(atalhoDoEvento(tecla("Tab"))).toBe("Tab");
    expect(atalhoDoEvento(tecla("Semicolon"))).toBe(";");
    expect(atalhoDoEvento(tecla("NumpadAdd"))).toBe("numadd");
    expect(atalhoDoEvento(tecla("MediaPlayPause"))).toBe("MediaPlayPause");
    expect(atalhoDoEvento(tecla("IntlBackslash", { ctrlKey: true }))).toBe("Ctrl+\\");
  });
});

describe("validação", () => {
  it("qualquer tecla completa é permitida; o sistema decide se pode registrar", () => {
    expect(problemaDoAtalho("M")).toBeNull();
    expect(problemaDoAtalho("Shift+M")).toBeNull();
    expect(problemaDoAtalho("F9")).toBeNull();
    expect(problemaDoAtalho("Ctrl+")).toMatch(/incomplet/);
  });
});

describe("exibição", () => {
  it("separa as teclas para leitura", () => {
    expect(formatarAtalho("Ctrl+Shift+M")).toBe("Ctrl + Shift + M");
    expect(formatarAtalho(null)).toBe("sem atalho");
  });
});
