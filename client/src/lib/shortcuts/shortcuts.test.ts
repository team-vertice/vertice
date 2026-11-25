import { describe, expect, it } from "vitest";
import { formatShortcut, shortcutFromEvent, shortcutProblem } from "./shortcuts";

const key = (code: string, mods: Partial<KeyboardEvent> = {}) =>
  ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods }) as KeyboardEvent;

describe("shortcut from the keyboard", () => {
  it("assembles the key combination in Electron format, using the physical key", () => {
    expect(shortcutFromEvent(key("KeyM", { ctrlKey: true, shiftKey: true }))).toBe("Ctrl+Shift+M");
    expect(shortcutFromEvent(key("Digit3", { altKey: true }))).toBe("Alt+3");
    expect(shortcutFromEvent(key("F8"))).toBe("F8");
    expect(shortcutFromEvent(key("ArrowUp", { metaKey: true }))).toBe("Super+Up");
    expect(shortcutFromEvent(key("Numpad5", { ctrlKey: true }))).toBe("Ctrl+num5");
  });

  it("just a modifier is still not a shortcut: the person is editing", () => {
    expect(shortcutFromEvent(key("ShiftLeft", { shiftKey: true }))).toBeNull();
    expect(shortcutFromEvent(key("ControlRight", { ctrlKey: true }))).toBeNull();
  });

  it("supports single keys, symbols, navigation and numeric keypad", () => {
    expect(shortcutFromEvent(key("KeyM"))).toBe("M");
    expect(shortcutFromEvent(key("Escape"))).toBe("Esc");
    expect(shortcutFromEvent(key("Tab"))).toBe("Tab");
    expect(shortcutFromEvent(key("Semicolon"))).toBe(";");
    expect(shortcutFromEvent(key("NumpadAdd"))).toBe("numadd");
    expect(shortcutFromEvent(key("MediaPlayPause"))).toBe("MediaPlayPause");
    expect(shortcutFromEvent(key("IntlBackslash", { ctrlKey: true }))).toBe("Ctrl+\\");
  });
});

describe("validation", () => {
  it("any full key is allowed; the system decides whether it can register", () => {
    expect(shortcutProblem("M")).toBeNull();
    expect(shortcutProblem("Shift+M")).toBeNull();
    expect(shortcutProblem("F9")).toBeNull();
    expect(shortcutProblem("Ctrl+")).toMatch(/incomplet/);
  });
});

describe("display", () => {
  it("separates the keys for reading", () => {
    expect(formatShortcut("Ctrl+Shift+M")).toBe("Ctrl + Shift + M");
    expect(formatShortcut(null)).toBe("sem atalho");
  });
});
