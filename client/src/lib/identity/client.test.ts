import { beforeEach, describe, expect, it } from "vitest";
import { useIdentity } from "@/stores/identity";
import type { ServerMessage } from "@/types/signaling-internal";
import { setDisplayName, ligarIdentidade, trocarUsuario } from "./client";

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
      token: "tok",
    },
    receber: (message: ServerMessage) => listener?.(message),
    enviadas: sent,
  };
}

describe("identity client", () => {
  beforeEach(() => {
    useIdentity.setState({ salvando: false, erro: null });
  });

  it("asks for the display name and badge you are recording", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });

    setDisplayName("Marina Costa");

    expect(falso.enviadas).toEqual([
      { type: "conta:exibicao", exibicao: "Marina Costa" },
    ]);
    expect(useIdentity.getState().salvando).toBe(true);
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
    setDisplayName("Marina");

    falso.receber({
      type: "conta:perfil",
      perfil: {
        id: "conta-1",
        userName: "marina",
        displayName: "Marina",
        owner: false,
        guest: false,
        roles: [],
        permissions: [],
      },
    });

    expect(useIdentity.getState().salvando).toBe(false);
    expect(useIdentity.getState().erro).toBeNull();
  });

  it("only shows the error that is from the tab account", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });
    setDisplayName("Marina");

    // role error: the roles screen shows it.
    falso.receber({
      type: "conta:erro",
      message: "Você não tem permissão para isso.",
      origem: "cargo:criar",
    });
    expect(useIdentity.getState().erro).toBeNull();
    expect(useIdentity.getState().salvando).toBe(true);

    falso.receber({
      type: "conta:erro",
      message: "Já existe alguém com esse nome de exibição.",
      codigo: "conflito",
      origem: "conta:exibicao",
    });
    expect(useIdentity.getState().erro).toMatch(/já existe alguém/i);
    expect(useIdentity.getState().salvando).toBe(false);
  });

  it("leaving clears the next person's error", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });
    useIdentity.setState({ erro: "antigo", salvando: true });

    falso.receber({ type: "deslogado" });

    expect(useIdentity.getState().erro).toBeNull();
    expect(useIdentity.getState().salvando).toBe(false);
  });
});
