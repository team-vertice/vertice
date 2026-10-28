import { beforeEach, describe, expect, it } from "vitest";
import { useCargos } from "@/stores/cargos";
import type { MensagemDoServidor } from "@/types/signaling";
import { criarCargo, ligarCargos, listarCargos } from "./cliente";

function canalFalso() {
  let listener: ((mensagem: MensagemDoServidor) => void) | null = null;
  const sent: unknown[] = [];
  return {
    canal: {
      aoReceber: (newItem: (mensagem: MensagemDoServidor) => void) => {
        listener = newItem;
        return () => {
          listener = null;
        };
      },
      enviar: (message: unknown) => sent.push(message),
    },
    receber: (message: MensagemDoServidor) => listener?.(message),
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

describe("cliente de cargos", () => {
  beforeEach(() => {
    useCargos.getState().limpar();
  });

  it("aplica a lista e seleciona o primeiro cargo", () => {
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

  it("erro do servidor vira mensagem na tela", () => {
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

  it("criar manda o protocolo e liga o estado de salvando", () => {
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

  it("listar pede a lista e marca carregando", () => {
    const falso = canalFalso();
    ligarCargos({ canal: falso.canal });
    listarCargos();
    expect(useCargos.getState().carregando).toBe(true);
    expect(falso.enviadas.at(-1)).toEqual({ type: "cargo:listar" });
  });

  it("deslogar limpa a tela de cargos", () => {
    const falso = canalFalso();
    ligarCargos({ canal: falso.canal });
    useCargos.setState({ cargos: [{ ...cargo, permissoes: ["moderar_chat"] }] });
    falso.receber({ type: "deslogado" });
    expect(useCargos.getState().cargos).toEqual([]);
  });
});
