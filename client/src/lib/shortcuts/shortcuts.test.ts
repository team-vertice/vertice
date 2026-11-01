import { describe, expect, it } from "vitest";
import { atalhoDoEvento, formatarAtalho, problemaDoAtalho } from "./shortcuts";

const tecla = (code: string, mods: Partial<KeyboardEvent> = {}) =>
  ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods }) as KeyboardEvent;

describe("shortcut from the keyboard", () => {
  it("assembles the key combination in Electron format, using the physical key", () => {
    expect(atalhoDoEvento(tecla("KeyM", { ctrlKey: true, shiftKey: true }))).toBe("Ctrl+Shift+M");
    expect(atalhoDoEvento(tecla("Digit3", { altKey: true }))).toBe("Alt+3");
    expect(atalhoDoEvento(tecla("F8"))).toBe("F8");
    expect(atalhoDoEvento(tecla("ArrowUp", { metaKey: true }))).toBe("Super+Up");
    expect(atalhoDoEvento(tecla("Numpad5", { ctrlKey: true }))).toBe("Ctrl+num5");
  });

  it("just a modifier is still not a shortcut: the person is editing", () => {
    expect(atalhoDoEvento(tecla("ShiftLeft", { shiftKey: true }))).toBeNull();
    expect(atalhoDoEvento(tecla("ControlRight", { ctrlKey: true }))).toBeNull();
  });

  it("supports single keys, symbols, navigation and numeric keypad", () => {
    expect(atalhoDoEvento(tecla("KeyM"))).toBe("M");
    expect(atalhoDoEvento(tecla("Escape"))).toBe("Esc");
    expect(atalhoDoEvento(tecla("Tab"))).toBe("Tab");
    expect(atalhoDoEvento(tecla("Semicolon"))).toBe(";");
    expect(atalhoDoEvento(tecla("NumpadAdd"))).toBe("numadd");
    expect(atalhoDoEvento(tecla("MediaPlayPause"))).toBe("MediaPlayPause");
    expect(atalhoDoEvento(tecla("IntlBackslash", { ctrlKey: true }))).toBe("Ctrl+\\");
  });
});

describe("validation", () => {
  it("any full key is allowed; the system decides whether it can register", () => {
    expect(problemaDoAtalho("M")).toBeNull();
    expect(problemaDoAtalho("Shift+M")).toBeNull();
    expect(problemaDoAtalho("F9")).toBeNull();
    expect(problemaDoAtalho("Ctrl+")).toMatch(/incomplet/);
  });
});

describe("display", () => {
  it("separates the keys for reading", () => {
    expect(formatarAtalho("Ctrl+Shift+M")).toBe("Ctrl + Shift + M");
    expect(formatarAtalho(null)).toBe("sem atalho");
  });
});
