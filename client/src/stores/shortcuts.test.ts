import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO } from "@/config";

describe("store de atalhos", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const open = async () => (await import("./shortcuts")).useAtalhos.getState();

  it("starts with Discord shortcuts, and keyless sound", async () => {
    expect((await open()).atalhos).toEqual({ microfone: "Ctrl+Shift+M", som: null, audio: "Ctrl+Shift+D" });
  });

  it("whoever only saved the two old shortcuts gets the new empty one", async () => {
    localStorage.setItem(ARMAZENAMENTO.atalhos, JSON.stringify({ microfone: "F9", audio: "F10" }));
    expect((await open()).atalhos).toEqual({ microfone: "F9", som: null, audio: "F10" });
  });

  it("saves the exchange and reads it back when opening", async () => {
    (await open()).definir("microfone", "F9");
    expect((await open()).atalhos.microfone).toBe("F9");
  });

  it("giving one action the key combination of another takes away from the other", async () => {
    const atalhos = await open();
    atalhos.definir("audio", "Ctrl+Shift+M");
    const { useAtalhos } = await import("./shortcuts");
    expect(useAtalhos.getState().atalhos).toEqual({ microfone: null, som: null, audio: "Ctrl+Shift+M" });
  });

  it("a corrupted stored value returns to the defaults", async () => {
    localStorage.setItem(ARMAZENAMENTO.atalhos, "{x");
    expect((await open()).atalhos.audio).toBe("Ctrl+Shift+D");
  });
});
