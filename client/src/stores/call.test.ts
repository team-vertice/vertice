import { beforeEach, describe, expect, it } from "vitest";
import { useCall } from "./call";

const pessoa = (id: string) => ({
  id,
  nome: id,
  conta: false,
  mudo: true,
  compartilhando: false,
  surdo: false,
});

describe("store da chamada", () => {
  beforeEach(() => useCall.setState({ participantes: [], sala: null }));

  it("only changes the indicated participant", () => {
    useCall.getState().sincronizarParticipantes([pessoa("a"), pessoa("b")]);
    useCall.getState().alterarParticipante("b", { mudo: false });
    expect(useCall.getState().participantes.map((p) => p.mudo)).toEqual([true, false]);
  });

  it("remove who left without changing the rest", () => {
    useCall.getState().sincronizarParticipantes([pessoa("a"), pessoa("b")]);
    useCall.getState().removerParticipante("a");
    expect(useCall.getState().participantes.map((p) => p.id)).toEqual(["b"]);
  });
});
