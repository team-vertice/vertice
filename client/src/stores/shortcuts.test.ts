import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";

describe("shortcuts store", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const open = async () => (await import("./shortcuts")).useShortcuts.getState();

  it("starts with Discord shortcuts, and keyless sound", async () => {
    expect((await open()).shortcuts).toEqual({ microfone: "Ctrl+Shift+M", som: null, audio: "Ctrl+Shift+D" });
  });

  it("whoever only saved the two old shortcuts gets the new empty one", async () => {
    localStorage.setItem(STORAGE.shortcuts, JSON.stringify({ microfone: "F9", audio: "F10" }));
    expect((await open()).shortcuts).toEqual({ microfone: "F9", som: null, audio: "F10" });
  });

  it("saves the exchange and reads it back when opening", async () => {
    (await open()).setShortcut("microfone", "F9");
    expect((await open()).shortcuts.microfone).toBe("F9");
  });

  it("giving one action the key combination of another takes away from the other", async () => {
    const shortcuts = await open();
    shortcuts.setShortcut("audio", "Ctrl+Shift+M");
    const { useShortcuts } = await import("./shortcuts");
    expect(useShortcuts.getState().shortcuts).toEqual({ microfone: null, som: null, audio: "Ctrl+Shift+M" });
  });

  it("a corrupted stored value returns to the defaults", async () => {
    localStorage.setItem(STORAGE.shortcuts, "{x");
    expect((await open()).shortcuts.audio).toBe("Ctrl+Shift+D");
  });
});
