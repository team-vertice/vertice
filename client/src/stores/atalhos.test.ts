import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO } from "@/config";

describe("store de atalhos", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const abrir = async () => (await import("./atalhos")).useAtalhos.getState();

  it("começa com os atalhos do Discord", async () => {
    expect((await abrir()).atalhos).toEqual({ microfone: "Ctrl+Shift+M", audio: "Ctrl+Shift+D" });
  });

  it("guarda a troca e lê de volta ao abrir", async () => {
    (await abrir()).definir("microfone", "F9");
    expect((await abrir()).atalhos.microfone).toBe("F9");
  });

  it("dar a uma ação a combinação de outra tira da outra", async () => {
    const atalhos = await abrir();
    atalhos.definir("audio", "Ctrl+Shift+M");
    const { useAtalhos } = await import("./atalhos");
    expect(useAtalhos.getState().atalhos).toEqual({ microfone: null, audio: "Ctrl+Shift+M" });
  });

  it("valor guardado estragado volta aos padrões", async () => {
    localStorage.setItem(ARMAZENAMENTO.atalhos, "{x");
    expect((await abrir()).atalhos.audio).toBe("Ctrl+Shift+D");
  });
});
