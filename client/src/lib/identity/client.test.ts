import { beforeEach, describe, expect, it } from "vitest";
import { useIdentidade } from "@/stores/identity";
import type { ServerMessage } from "@/types/signaling";
import { definirExibicao, ligarIdentidade, trocarUsuario } from "./client";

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

describe("identity client", () => {
  beforeEach(() => {
    useIdentidade.setState({ salvando: false, erro: null });
  });

  it("asks for the display name and badge you are recording", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });

    definirExibicao("Marina Costa");

    expect(falso.enviadas).toEqual([
      { type: "conta:exibicao", exibicao: "Marina Costa" },
    ]);
    expect(useIdentidade.getState().salvando).toBe(true);
  });

  it("change login along with password", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });

    trocarUsuario("marina-nova", "senha-boa-123");

    expect(falso.enviadas).toEqual([
      { type: "conta:usuario", usuario: "marina-nova", senha: "senha-boa-123" },
    ]);
  });

  it("the new profile ends the recording", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });
    definirExibicao("Marina");

    falso.receber({
      type: "conta:perfil",
      perfil: {
        id: "conta-1",
        usuario: "marina",
        exibicao: "Marina",
        dono: false,
        convidado: false,
        cargos: [],
        permissoes: [],
      },
    });

    expect(useIdentidade.getState().salvando).toBe(false);
    expect(useIdentidade.getState().erro).toBeNull();
  });

  it("only shows the error that is from the tab account", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });
    definirExibicao("Marina");

    // role error: the roles screen shows it.
    falso.receber({
      type: "conta:erro",
      message: "Você não tem permissão para isso.",
      origem: "cargo:criar",
    });
    expect(useIdentidade.getState().erro).toBeNull();
    expect(useIdentidade.getState().salvando).toBe(true);

    falso.receber({
      type: "conta:erro",
      message: "Já existe alguém com esse nome de exibição.",
      codigo: "conflito",
      origem: "conta:exibicao",
    });
    expect(useIdentidade.getState().erro).toMatch(/já existe alguém/i);
    expect(useIdentidade.getState().salvando).toBe(false);
  });

  it("leaving clears the next person's error", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });
    useIdentidade.setState({ erro: "antigo", salvando: true });

    falso.receber({ type: "deslogado" });

    expect(useIdentidade.getState().erro).toBeNull();
    expect(useIdentidade.getState().salvando).toBe(false);
  });
});
