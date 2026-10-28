import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { usePessoas } from "@/stores/pessoas";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";
import { ligarPessoas, pedirPessoas } from "./pessoas";

/**
 * Fake channel: saves what was sent and lets the test "receive".
 */
function canalFalso() {
  let listener: ((m: MensagemDoServidor) => void) | null = null;
  const sent: MensagemDoCliente[] = [];
  return {
    enviadas: sent,
    aoReceber: (f: (m: MensagemDoServidor) => void) => {
      listener = f;
      return () => (listener = null);
    },
    enviar: (m: MensagemDoCliente) => sent.push(m),
    chegar: (m: MensagemDoServidor) => listener?.(m),
  };
}

describe("lista de quem enxerga o canal", () => {
  let canal: ReturnType<typeof canalFalso>;
  let desligar: () => void;

  beforeAll(() => {
    canal = canalFalso();
    desligar = ligarPessoas({ canal });
  });
  beforeEach(() => {
    canal.enviadas.length = 0;
    usePessoas.setState({ listas: {}, carregando: {}, erro: {} });
  });

  it("pede a lista e guarda a resposta", () => {
    pedirPessoas("MURAL");
    expect(canal.enviadas).toEqual([{ type: "sala:pessoas", code: "MURAL" }]);
    expect(usePessoas.getState().carregando.MURAL).toBe(true);

    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    expect(usePessoas.getState().listas.MURAL).toEqual([{ usuario: "ana", online: true }]);
    expect(usePessoas.getState().carregando.MURAL).toBe(false);

    // You already have a list: the server notifies you of changes, you don't need to ask again.
    pedirPessoas("MURAL");
    expect(canal.enviadas).toHaveLength(1);
  });

  it("o aviso de presença substitui a lista antiga", () => {
    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: false }],
    });
    expect(usePessoas.getState().listas.MURAL).toEqual([{ usuario: "ana", online: false }]);
  });

  it("erro fica guardado e o próximo pedido tenta de novo", () => {
    canal.chegar({ type: "sala:pessoas", code: "MURAL", pessoas: [], erro: "falhou" });
    expect(usePessoas.getState().erro.MURAL).toBe("falhou");
    pedirPessoas("MURAL");
    expect(canal.enviadas).toHaveLength(1);
  });

  it("sala apagada some da memória", () => {
    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    canal.chegar({ type: "sala-apagada", code: "MURAL", message: "apagada" });
    expect(usePessoas.getState().listas.MURAL).toBeUndefined();
    expect(usePessoas.getState().erro.MURAL).toBeUndefined();
  });

  it("sem ligação, pedir não faz nada", () => {
    desligar();
    pedirPessoas("MURAL");
    expect(canal.enviadas).toHaveLength(0);
    expect(usePessoas.getState().carregando.MURAL).toBeUndefined();
  });

  it("fim de sessão esquece todas as listas", () => {
    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    usePessoas.getState().limpar();
    expect(usePessoas.getState().listas).toEqual({});
    expect(usePessoas.getState().carregando).toEqual({});
    expect(usePessoas.getState().erro).toEqual({});
  });
});
