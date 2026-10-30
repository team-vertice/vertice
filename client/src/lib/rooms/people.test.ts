import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { usePessoas } from "@/stores/people";
import type { ClientMessage, ServerMessage } from "@/types/signaling";
import { ligarPessoas, pedirPessoas } from "./people";

/**
 * Fake channel: saves what was sent and lets the test "receive".
 */
function canalFalso() {
  let listener: ((m: ServerMessage) => void) | null = null;
  const sent: ClientMessage[] = [];
  return {
    enviadas: sent,
    aoReceber: (f: (m: ServerMessage) => void) => {
      listener = f;
      return () => (listener = null);
    },
    enviar: (m: ClientMessage) => sent.push(m),
    chegar: (m: ServerMessage) => listener?.(m),
  };
}

describe("list of who views the channel", () => {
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

  it("asks for the list and saves the answer", () => {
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

  it("presence notice replaces the old list", () => {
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

  it("error is saved and the next request tries again", () => {
    canal.chegar({ type: "sala:pessoas", code: "MURAL", pessoas: [], erro: "falhou" });
    expect(usePessoas.getState().erro.MURAL).toBe("falhou");
    pedirPessoas("MURAL");
    expect(canal.enviadas).toHaveLength(1);
  });

  it("room deleted disappears from memory", () => {
    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    canal.chegar({ type: "sala-apagada", code: "MURAL", message: "apagada" });
    expect(usePessoas.getState().listas.MURAL).toBeUndefined();
    expect(usePessoas.getState().erro.MURAL).toBeUndefined();
  });

  it("without a call, asking does nothing", () => {
    desligar();
    pedirPessoas("MURAL");
    expect(canal.enviadas).toHaveLength(0);
    expect(usePessoas.getState().carregando.MURAL).toBeUndefined();
  });

  it("end session forget all lists", () => {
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
