import { beforeEach, describe, expect, it } from "vitest";
import { useChamada } from "./chamada";

const pessoa = (id: string) => ({
  id,
  nome: id,
  conta: false,
  mudo: true,
  compartilhando: false,
  surdo: false,
});

describe("store da chamada", () => {
  beforeEach(() => useChamada.setState({ participantes: [], sala: null }));

  it("altera só o participante indicado", () => {
    useChamada.getState().sincronizarParticipantes([pessoa("a"), pessoa("b")]);
    useChamada.getState().alterarParticipante("b", { mudo: false });
    expect(useChamada.getState().participantes.map((p) => p.mudo)).toEqual([true, false]);
  });

  it("remove quem saiu sem mexer no resto", () => {
    useChamada.getState().sincronizarParticipantes([pessoa("a"), pessoa("b")]);
    useChamada.getState().removerParticipante("a");
    expect(useChamada.getState().participantes.map((p) => p.id)).toEqual(["b"]);
  });
});
