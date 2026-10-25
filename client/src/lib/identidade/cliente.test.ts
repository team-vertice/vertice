import { beforeEach, describe, expect, it } from "vitest";
import { useIdentidade } from "@/stores/identidade";
import type { MensagemDoServidor } from "@/types/signaling";
import { definirExibicao, ligarIdentidade, trocarUsuario } from "./cliente";

function canalFalso() {
  let ouvinte: ((mensagem: MensagemDoServidor) => void) | null = null;
  const enviadas: unknown[] = [];
  return {
    canal: {
      aoReceber: (novo: (mensagem: MensagemDoServidor) => void) => {
        ouvinte = novo;
        return () => {
          ouvinte = null;
        };
      },
      enviar: (mensagem: unknown) => enviadas.push(mensagem),
    },
    receber: (mensagem: MensagemDoServidor) => ouvinte?.(mensagem),
    enviadas,
  };
}

describe("cliente da identidade", () => {
  beforeEach(() => {
    useIdentidade.setState({ salvando: false, erro: null });
  });

  it("pede o nome de exibição e marca que está gravando", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });

    definirExibicao("Marina Costa");

    expect(falso.enviadas).toEqual([
      { type: "conta:exibicao", exibicao: "Marina Costa" },
    ]);
    expect(useIdentidade.getState().salvando).toBe(true);
  });

  it("troca o login junto com a senha", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });

    trocarUsuario("marina-nova", "senha-boa-123");

    expect(falso.enviadas).toEqual([
      { type: "conta:usuario", usuario: "marina-nova", senha: "senha-boa-123" },
    ]);
  });

  it("o perfil novo encerra a gravação", () => {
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

  it("só mostra o erro que é da aba Conta", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });
    definirExibicao("Marina");

    // Erro de cargo: a tela de cargos é quem mostra.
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

  it("sair limpa o erro da próxima pessoa", () => {
    const falso = canalFalso();
    ligarIdentidade({ canal: falso.canal });
    useIdentidade.setState({ erro: "antigo", salvando: true });

    falso.receber({ type: "deslogado" });

    expect(useIdentidade.getState().erro).toBeNull();
    expect(useIdentidade.getState().salvando).toBe(false);
  });
});
