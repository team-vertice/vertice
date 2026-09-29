import { beforeEach, describe, expect, it } from "vitest";
import { useTransmissao } from "./transmissao";

describe("store da transmissão", () => {
  beforeEach(() => {
    localStorage.clear();
    useTransmissao.setState({
      modo: "grade",
      modoEscolhidoPeloUsuario: false,
      transmissoes: [],
    });
  });

  it("destaca sozinha a primeira transmissão que aparece", () => {
    useTransmissao.getState().definirTransmissoes(["par-1"]);
    expect(useTransmissao.getState().modo).toBe("destaque");
  });

  it("não sobrepõe o modo que o usuário escolheu", () => {
    useTransmissao.getState().definirModo("grade");
    useTransmissao.getState().definirTransmissoes(["par-1"]);
    expect(useTransmissao.getState().modo).toBe("grade");
  });

  it("volta para a grade quando ninguém mais compartilha", () => {
    useTransmissao.getState().definirTransmissoes(["par-1"]);
    useTransmissao.getState().definirTransmissoes([]);
    expect(useTransmissao.getState().modo).toBe("grade");
  });

  it("abre o seletor já com a saída padrão marcada", () => {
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
    const estado = useTransmissao.getState();
    expect(estado.saidaEscolhida).toBe("b");
    expect(estado.comAudio).toBe(true);
    expect(estado.fonteEscolhida).toBeNull();
  });
});
