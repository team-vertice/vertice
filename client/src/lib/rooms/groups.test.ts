import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ARMAZENAMENTO } from "@/config";
import type { LayoutDasSalas } from "@/lib/rooms/layout";
import { useGrupos } from "@/stores/groups";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";
import { ligarGrupos, pedirGrupos, salvarGrupos } from "./groups";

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

const LAYOUT: LayoutDasSalas = {
  grupos: [{ id: "g1", nome: "Salas", salas: ["PATIO", "MURAL"] }],
  soltas: ["ESTUDIO"],
};

const cache = () => JSON.parse(localStorage.getItem(ARMAZENAMENTO.gruposDasSalas) ?? "null");

describe("grupos pelo canal", () => {
  let canal: ReturnType<typeof canalFalso>;
  let desligar: () => void;

  beforeAll(() => {
    canal = canalFalso();
    desligar = ligarGrupos({ canal });
  });
  beforeEach(() => {
    canal.enviadas.length = 0;
    localStorage.clear();
    useGrupos.setState({ layout: null, podeEditar: true, recebido: false });
  });

  it("guarda o layout e o direito de editar que o servidor mandou", () => {
    canal.chegar({ type: "sala:grupos", layout: LAYOUT, podeEditar: false });
    expect(useGrupos.getState()).toMatchObject({
      layout: LAYOUT,
      podeEditar: false,
      recebido: true,
    });
    // The cache leaves the next opening with the right groups.
    expect(cache()).toEqual(LAYOUT);
  });

  it("servidor sem grupos não apaga o cache", () => {
    localStorage.setItem(ARMAZENAMENTO.gruposDasSalas, JSON.stringify(LAYOUT));
    canal.chegar({ type: "sala:grupos", layout: null, podeEditar: true });
    expect(useGrupos.getState().layout).toBeNull();
    expect(cache()).toEqual(LAYOUT);
  });

  it("pede o layout ao servidor", () => {
    pedirGrupos();
    expect(canal.enviadas).toContainEqual({ type: "sala:grupos" });
  });

  it("salvar manda o layout inteiro e já vale na tela", () => {
    salvarGrupos(LAYOUT);
    expect(canal.enviadas).toContainEqual({ type: "sala:grupos:salvar", layout: LAYOUT });
    expect(useGrupos.getState().layout).toEqual(LAYOUT);
    expect(cache()).toEqual(LAYOUT);
  });

  it("sem permissão, salvar não faz nada", () => {
    useGrupos.setState({ podeEditar: false });
    salvarGrupos(LAYOUT);
    expect(canal.enviadas).toHaveLength(0);
    expect(useGrupos.getState().layout).toBeNull();
    expect(cache()).toBeNull();
  });

  it("desligar para de escutar", () => {
    desligar();
    canal.chegar({ type: "sala:grupos", layout: LAYOUT, podeEditar: true });
    expect(useGrupos.getState().layout).toBeNull();
  });
});
