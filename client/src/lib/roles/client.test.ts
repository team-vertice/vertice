import { beforeEach, describe, expect, it } from "vitest";
import { useRoles } from "@/stores/roles";
import type { ServerMessage } from "@/types/signaling-internal";
import { createRole, connectRoles, listRoles } from "./client";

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
  name: "DJ",
  color: "#c7f277",
  position: 40,
  permissions: ["moderar_chat"] as const,
  system: false,
};

describe("role client", () => {
  beforeEach(() => {
    useRoles.getState().limpar();
  });

  it("apply the list and select the first role", () => {
    const falso = canalFalso();
    connectRoles({ canal: falso.canal });
    falso.receber({
      type: "cargo:lista",
      cargos: [{ ...cargo, permissions: ["moderar_chat"] }],
      meuCargoMaximo: 1000,
    });
    expect(useRoles.getState().cargos).toHaveLength(1);
    expect(useRoles.getState().selecionadoId).toBe("dj");
    expect(useRoles.getState().meuCargoMaximo).toBe(1000);
  });

  it("aplica membros e atualiza um membro isolado", () => {
    const falso = canalFalso();
    connectRoles({ canal: falso.canal });
    falso.receber({
      type: "membro:lista",
      membros: [
        {
          accountId: "1",
          userName: "marina",
          email: null,
          owner: false,
          roles: [{ ...cargo, permissions: ["moderar_chat"] }],
        },
      ],
    });
    falso.receber({
      type: "membro:atualizado",
      membro: {
        accountId: "1",
        userName: "marina",
        email: null,
        owner: false,
        roles: [],
      },
    });
    expect(useRoles.getState().membros[0]?.roles).toEqual([]);
  });

  it("server error becomes message on screen", () => {
    const falso = canalFalso();
    connectRoles({ canal: falso.canal });
    falso.receber({
      type: "conta:erro",
      message: "Você não tem permissão para isso.",
      codigo: "permissao",
    });
    expect(useRoles.getState().erro).toBe(
      "Você não tem permissão para isso.",
    );
    expect(useRoles.getState().salvando).toBe(false);
  });

  it("create sends the protocol and turns on the saving state", () => {
    const falso = canalFalso();
    connectRoles({ canal: falso.canal });
    createRole("DJ", "#c7f277", ["moderar_chat"]);
    expect(useRoles.getState().salvando).toBe(true);
    expect(falso.enviadas.at(-1)).toEqual({
      type: "cargo:criar",
      nome: "DJ",
      cor: "#c7f277",
      permissoes: ["moderar_chat"],
    });
  });

  it("list asks for the list and marks by loading", () => {
    const falso = canalFalso();
    connectRoles({ canal: falso.canal });
    listRoles();
    expect(useRoles.getState().carregando).toBe(true);
    expect(falso.enviadas.at(-1)).toEqual({ type: "cargo:listar" });
  });

  it("logging out clears the roles screen", () => {
    const falso = canalFalso();
    connectRoles({ canal: falso.canal });
    useRoles.setState({ cargos: [{ ...cargo, permissions: ["moderar_chat"] }] });
    falso.receber({ type: "deslogado" });
    expect(useRoles.getState().cargos).toEqual([]);
  });
});
