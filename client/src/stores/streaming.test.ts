import { beforeEach, describe, expect, it } from "vitest";
import { useTransmissao } from "./streaming";

describe("stream store", () => {
  beforeEach(() => {
    localStorage.clear();
    useTransmissao.setState({
      modo: "grade",
      modoEscolhidoPeloUsuario: false,
      transmissoes: [],
    });
  });

  it("highlights the first stream that appears on its own", () => {
    useTransmissao.getState().definirTransmissoes(["par-1"]);
    expect(useTransmissao.getState().modo).toBe("destaque");
  });

  it("does not override the mode the user chose", () => {
    useTransmissao.getState().definirModo("grade");
    useTransmissao.getState().definirTransmissoes(["par-1"]);
    expect(useTransmissao.getState().modo).toBe("grade");
  });

  it("back to the grid when no one else shares", () => {
    useTransmissao.getState().definirTransmissoes(["par-1"]);
    useTransmissao.getState().definirTransmissoes([]);
    expect(useTransmissao.getState().modo).toBe("grade");
  });

  it("opens the selector with the default output selected", () => {
    useTransmissao.getState().abrirSeletor({
      fontes: [{ id: "tela:0", name: "Tela 1", kind: "screen", thumbnail: null, icon: null }],
      saidas: [
        { id: "a", name: "Fones", isDefault: false },
        { id: "b", name: "Alto-falantes", isDefault: true },
      ],
      audioDisponivel: true,
      audioExcluiProprio: true,
      modoDeAudio: "virtual-source",
    });
    const state = useTransmissao.getState();
    expect(state.saidaEscolhida).toBe("b");
    expect(state.comAudio).toBe(true);
    expect(state.fonteEscolhida).toBeNull();
  });
});
