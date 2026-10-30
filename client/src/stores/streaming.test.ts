import { beforeEach, describe, expect, it } from "vitest";
import { useStreaming } from "./streaming";

describe("stream store", () => {
  beforeEach(() => {
    localStorage.clear();
    useStreaming.setState({
      modo: "grade",
      modoEscolhidoPeloUsuario: false,
      transmissoes: [],
    });
  });

  it("highlights the first stream that appears on its own", () => {
    useStreaming.getState().definirTransmissoes(["par-1"]);
    expect(useStreaming.getState().modo).toBe("destaque");
  });

  it("does not override the mode the user chose", () => {
    useStreaming.getState().definirModo("grade");
    useStreaming.getState().definirTransmissoes(["par-1"]);
    expect(useStreaming.getState().modo).toBe("grade");
  });

  it("back to the grid when no one else shares", () => {
    useStreaming.getState().definirTransmissoes(["par-1"]);
    useStreaming.getState().definirTransmissoes([]);
    expect(useStreaming.getState().modo).toBe("grade");
  });

  it("opens the selector with the default output selected", () => {
    useStreaming.getState().abrirSeletor({
      fontes: [{ id: "tela:0", name: "Tela 1", kind: "screen", thumbnail: null, icon: null }],
      saidas: [
        { id: "a", name: "Fones", isDefault: false },
        { id: "b", name: "Alto-falantes", isDefault: true },
      ],
      audioDisponivel: true,
      audioExcluiProprio: true,
      modoDeAudio: "virtual-source",
    });
    const state = useStreaming.getState();
    expect(state.saidaEscolhida).toBe("b");
    expect(state.comAudio).toBe(true);
    expect(state.fonteEscolhida).toBeNull();
  });
});
