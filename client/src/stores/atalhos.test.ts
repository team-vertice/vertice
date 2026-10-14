import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO } from "@/config";

describe("store de atalhos", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const abrir = async () => (await import("./atalhos")).useAtalhos.getState();

  it("começa com os atalhos do Discord, e o só-som sem tecla", async () => {
    expect((await abrir()).atalhos).toEqual({ microfone: "Ctrl+Shift+M", som: null, audio: "Ctrl+Shift+D" });
  });

  it("quem guardou só os dois atalhos antigos ganha o novo vazio", async () => {
    localStorage.setItem(ARMAZENAMENTO.atalhos, JSON.stringify({ microfone: "F9", audio: "F10" }));
    expect((await abrir()).atalhos).toEqual({ microfone: "F9", som: null, audio: "F10" });
  });

  it("guarda a troca e lê de volta ao abrir", async () => {
    (await abrir()).definir("microfone", "F9");
    expect((await abrir()).atalhos.microfone).toBe("F9");
  });

  it("dar a uma ação a combinação de outra tira da outra", async () => {
    const atalhos = await abrir();
    atalhos.definir("audio", "Ctrl+Shift+M");
    const { useAtalhos } = await import("./atalhos");
    expect(useAtalhos.getState().atalhos).toEqual({ microfone: null, som: null, audio: "Ctrl+Shift+M" });
  });

  it("valor guardado estragado volta aos padrões", async () => {
    localStorage.setItem(ARMAZENAMENTO.atalhos, "{x");
    expect((await abrir()).atalhos.audio).toBe("Ctrl+Shift+D");
  });
});
