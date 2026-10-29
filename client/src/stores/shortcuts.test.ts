import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO } from "@/config";

describe("store de atalhos", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const open = async () => (await import("./shortcuts")).useAtalhos.getState();

  it("começa com os atalhos do Discord, e o só-som sem tecla", async () => {
    expect((await open()).atalhos).toEqual({ microfone: "Ctrl+Shift+M", som: null, audio: "Ctrl+Shift+D" });
  });

  it("quem guardou só os dois atalhos antigos ganha o novo vazio", async () => {
    localStorage.setItem(ARMAZENAMENTO.atalhos, JSON.stringify({ microfone: "F9", audio: "F10" }));
    expect((await open()).atalhos).toEqual({ microfone: "F9", som: null, audio: "F10" });
  });

  it("guarda a troca e lê de volta ao abrir", async () => {
    (await open()).definir("microfone", "F9");
    expect((await open()).atalhos.microfone).toBe("F9");
  });

  it("dar a uma ação a combinação de outra tira da outra", async () => {
    const atalhos = await open();
    atalhos.definir("audio", "Ctrl+Shift+M");
    const { useAtalhos } = await import("./shortcuts");
    expect(useAtalhos.getState().atalhos).toEqual({ microfone: null, som: null, audio: "Ctrl+Shift+M" });
  });

  it("valor guardado estragado volta aos padrões", async () => {
    localStorage.setItem(ARMAZENAMENTO.atalhos, "{x");
    expect((await open()).atalhos.audio).toBe("Ctrl+Shift+D");
  });
});
