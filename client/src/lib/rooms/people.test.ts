import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { usePeople } from "@/stores/people";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";
import { connectPeople, requestPeople } from "./people";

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
    desligar = connectPeople({ canal });
  });
  beforeEach(() => {
    canal.enviadas.length = 0;
    usePeople.setState({ listas: {}, carregando: {}, erro: {} });
  });

  it("asks for the list and saves the answer", () => {
    requestPeople("MURAL");
    expect(canal.enviadas).toEqual([{ type: "sala:pessoas", code: "MURAL" }]);
    expect(usePeople.getState().carregando.MURAL).toBe(true);

    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    expect(usePeople.getState().listas.MURAL).toEqual([{ usuario: "ana", online: true }]);
    expect(usePeople.getState().carregando.MURAL).toBe(false);

    // You already have a list: the server notifies you of changes, you don't need to ask again.
    requestPeople("MURAL");
    expect(canal.enviadas).toHaveLength(1);
  });

  it("force re-asks even when the list already exists", () => {
    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    canal.enviadas.length = 0;
    requestPeople("MURAL", { force: true });
    expect(canal.enviadas).toEqual([{ type: "sala:pessoas", code: "MURAL" }]);
    // The list stays on screen while the response is on the way.
    expect(usePeople.getState().listas.MURAL).toHaveLength(1);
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
    expect(usePeople.getState().listas.MURAL).toEqual([{ usuario: "ana", online: false }]);
  });

  it("error is saved and the next request tries again", () => {
    canal.chegar({ type: "sala:pessoas", code: "MURAL", pessoas: [], erro: "falhou" });
    expect(usePeople.getState().erro.MURAL).toBe("falhou");
    requestPeople("MURAL");
    expect(canal.enviadas).toHaveLength(1);
  });

  it("asks again for the lists already in memory after authentication", () => {
    usePeople.setState({
      listas: {
        "": [{ usuario: "ana", online: true }],
        MURAL: [{ usuario: "ana", online: true }],
      },
      carregando: {},
      erro: {},
    });
    canal.chegar({
      type: "auth",
      acesso: "x",
      expiraEm: 0,
      perfil: {},
    } as unknown as ServerMessage);
    expect(canal.enviadas).toHaveLength(2);
    expect(canal.enviadas).toEqual(
      expect.arrayContaining([
        { type: "pessoas:servidor" },
        { type: "sala:pessoas", code: "MURAL" },
      ]),
    );
  });

  it("also subscribes again when the seat is resumed", () => {
    usePeople.setState({ listas: { MURAL: [] }, carregando: {}, erro: {} });
    canal.chegar({ type: "retomado" } as unknown as ServerMessage);
    expect(canal.enviadas).toEqual([{ type: "sala:pessoas", code: "MURAL" }]);
  });

  it("room deleted disappears from memory", () => {
    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    canal.chegar({ type: "sala-apagada", code: "MURAL", message: "apagada" });
    expect(usePeople.getState().listas.MURAL).toBeUndefined();
    expect(usePeople.getState().erro.MURAL).toBeUndefined();
  });

  it("without a call, asking does nothing", () => {
    desligar();
    requestPeople("MURAL");
    expect(canal.enviadas).toHaveLength(0);
    expect(usePeople.getState().carregando.MURAL).toBeUndefined();
  });

  it("end session forget all lists", () => {
    canal.chegar({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    usePeople.getState().limpar();
    expect(usePeople.getState().listas).toEqual({});
    expect(usePeople.getState().carregando).toEqual({});
    expect(usePeople.getState().erro).toEqual({});
  });
});
