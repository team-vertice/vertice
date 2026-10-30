import { beforeEach, describe, expect, it } from "vitest";
import { useCargos } from "@/stores/roles";
import type { ServerMessage } from "@/types/signaling";
import { criarCargo, ligarCargos, listarCargos } from "./client";

function canalFalso() {
  let listener: ((mensagem: ServerMessage) => void) | null = null;
  const sent: unknown[] = [];
  return {
    canal: {
      aoReceber: (newItem: (mensagem: ServerMessage) => void) => {
        listener = newItem;
        return () => {
          listener = null;
        };
      },
      enviar: (message: unknown) => sent.push(message),
    },
    receber: (message: ServerMessage) => listener?.(message),
    enviadas: sent,
  };
}

const cargo = {
  id: "dj",
  nome: "DJ",
  cor: "#c7f277",
  posicao: 40,
  permissoes: ["moderar_chat"] as const,
  sistema: false,
};

describe("role client", () => {
  beforeEach(() => {
    useCargos.getState().limpar();
  });

  it("apply the list and select the first role", () => {
    const falso = canalFalso();
    ligarCargos({ canal: falso.canal });
    falso.receber({
      type: "cargo:lista",
      cargos: [{ ...cargo, permissoes: ["moderar_chat"] }],
      meuCargoMaximo: 1000,
    });
    expect(useCargos.getState().cargos).toHaveLength(1);
    expect(useCargos.getState().selecionadoId).toBe("dj");
    expect(useCargos.getState().meuCargoMaximo).toBe(1000);
  });

  it("aplica membros e atualiza um membro isolado", () => {
    const falso = canalFalso();
    ligarCargos({ canal: falso.canal });
    falso.receber({
      type: "membro:lista",
      membros: [
        {
          contaId: "1",
          usuario: "marina",
          email: null,
          dono: false,
          cargos: [{ ...cargo, permissoes: ["moderar_chat"] }],
        },
      ],
    });
    falso.receber({
      type: "membro:atualizado",
      membro: {
        contaId: "1",
        usuario: "marina",
        email: null,
        dono: false,
        cargos: [],
      },
    });
    expect(useCargos.getState().membros[0]?.cargos).toEqual([]);
  });

  it("server error becomes message on screen", () => {
    const falso = canalFalso();
    ligarCargos({ canal: falso.canal });
    falso.receber({
      type: "conta:erro",
      message: "Você não tem permissão para isso.",
      codigo: "permissao",
    });
    expect(useCargos.getState().erro).toBe(
      "Você não tem permissão para isso.",
    );
    expect(useCargos.getState().salvando).toBe(false);
  });

  it("create sends the protocol and turns on the saving state", () => {
    const falso = canalFalso();
    ligarCargos({ canal: falso.canal });
    criarCargo("DJ", "#c7f277", ["moderar_chat"]);
    expect(useCargos.getState().salvando).toBe(true);
    expect(falso.enviadas.at(-1)).toEqual({
      type: "cargo:criar",
      nome: "DJ",
      cor: "#c7f277",
      permissoes: ["moderar_chat"],
    });
  });

  it("list asks for the list and marks by loading", () => {
    const falso = canalFalso();
    ligarCargos({ canal: falso.canal });
    listarCargos();
    expect(useCargos.getState().carregando).toBe(true);
    expect(falso.enviadas.at(-1)).toEqual({ type: "cargo:listar" });
  });

  it("logging out clears the roles screen", () => {
    const falso = canalFalso();
    ligarCargos({ canal: falso.canal });
    useCargos.setState({ cargos: [{ ...cargo, permissoes: ["moderar_chat"] }] });
    falso.receber({ type: "deslogado" });
    expect(useCargos.getState().cargos).toEqual([]);
  });
});
