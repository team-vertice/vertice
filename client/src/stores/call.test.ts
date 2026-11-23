import { beforeEach, describe, expect, it } from "vitest";
import { useCall } from "./call";

const person = (id: string) => ({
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
    useCall.getState().sincronizarParticipantes([person("a"), person("b")]);
    useCall.getState().alterarParticipante("b", { mudo: false });
    expect(useCall.getState().participantes.map((p) => p.mudo)).toEqual([true, false]);
  });

  it("remove who left without changing the rest", () => {
    useCall.getState().sincronizarParticipantes([person("a"), person("b")]);
    useCall.getState().removeParticipant("a");
    expect(useCall.getState().participantes.map((p) => p.id)).toEqual(["b"]);
  });

  it("keeps the VPN count of the open room and of the sidebar in sync", () => {
    const vpn = { ativo: true, capacidade: 8, conectados: 0 };
    useCall.setState({
      sala: { code: "PATIO", name: "Pátio", vpn } as never,
      salas: [
        { code: "PATIO", name: "Pátio", vpn } as never,
        { code: "OUTRA", name: "Outra", vpn: { ...vpn } } as never,
      ],
    });

    useCall
      .getState()
      .atualizarRedeDaSala("PATIO", { ...vpn, conectados: 3 });

    expect(useCall.getState().sala?.vpn?.conectados).toBe(3);
    expect(useCall.getState().salas[0]?.vpn?.conectados).toBe(3);
    // A broadcast about another room must not touch this one.
    expect(useCall.getState().salas[1]?.vpn?.conectados).toBe(0);
  });
});
