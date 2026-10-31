import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { STORAGE } from "@/config";
import type { RoomLayout } from "@/lib/rooms/layout";
import { useGroups } from "@/stores/groups";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";
import { connectGroups, requestGroups, saveGroups } from "./groups";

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

const LAYOUT: RoomLayout = {
  grupos: [{ id: "g1", nome: "Salas", salas: ["PATIO", "MURAL"] }],
  soltas: ["ESTUDIO"],
};

const cache = () => JSON.parse(localStorage.getItem(STORAGE.gruposDasSalas) ?? "null");

describe("groups by channel", () => {
  let canal: ReturnType<typeof canalFalso>;
  let desligar: () => void;

  beforeAll(() => {
    canal = canalFalso();
    desligar = connectGroups({ canal });
  });
  beforeEach(() => {
    canal.enviadas.length = 0;
    localStorage.clear();
    useGroups.setState({ layout: null, podeEditar: true, recebido: false });
  });

  it("saves the layout and the right to edit that the server sent", () => {
    canal.chegar({ type: "sala:grupos", layout: LAYOUT, podeEditar: false });
    expect(useGroups.getState()).toMatchObject({
      layout: LAYOUT,
      podeEditar: false,
      recebido: true,
    });
    // The cache leaves the next opening with the right groups.
    expect(cache()).toEqual(LAYOUT);
  });

  it("server without groups does not clear cache", () => {
    localStorage.setItem(STORAGE.gruposDasSalas, JSON.stringify(LAYOUT));
    canal.chegar({ type: "sala:grupos", layout: null, podeEditar: true });
    expect(useGroups.getState().layout).toBeNull();
    expect(cache()).toEqual(LAYOUT);
  });

  it("asks the server for the layout", () => {
    requestGroups();
    expect(canal.enviadas).toContainEqual({ type: "sala:grupos" });
  });

  it("saving sends the entire layout and is already valid on the screen", () => {
    saveGroups(LAYOUT);
    expect(canal.enviadas).toContainEqual({ type: "sala:grupos:salvar", layout: LAYOUT });
    expect(useGroups.getState().layout).toEqual(LAYOUT);
    expect(cache()).toEqual(LAYOUT);
  });

  it("without permission, saving does nothing", () => {
    useGroups.setState({ podeEditar: false });
    saveGroups(LAYOUT);
    expect(canal.enviadas).toHaveLength(0);
    expect(useGroups.getState().layout).toBeNull();
    expect(cache()).toBeNull();
  });

  it("turning off stops listening", () => {
    desligar();
    canal.chegar({ type: "sala:grupos", layout: LAYOUT, podeEditar: true });
    expect(useGroups.getState().layout).toBeNull();
  });
});
