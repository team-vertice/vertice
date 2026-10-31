// Bot commands on the client: ask the server, save by room and forget
// when the room disappears. The dummy channel imitates the signaling socket.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { useCommands } from "@/stores/commands";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";
import { ligarComandos, pedirComandos } from "./commands";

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

const BOTS = [
  {
    id: "b1",
    usuario: "musica",
    exibicao: "Música",
    prefix: "!",
    comandos: [{ nome: "tocar", descricao: "toca uma faixa" }],
  },
];

describe("channel bot commands", () => {
  let canal: ReturnType<typeof canalFalso>;
  let desligar: () => void;

  beforeAll(() => {
    canal = canalFalso();
    desligar = ligarComandos({ canal });
  });
  beforeEach(() => {
    canal.enviadas.length = 0;
    useCommands.setState({ listas: {}, carregando: {} });
  });

  it("pede e guarda a resposta", () => {
    pedirComandos("MURAL");
    expect(canal.enviadas).toEqual([{ type: "sala:comandos", code: "MURAL" }]);
    expect(useCommands.getState().carregando.MURAL).toBe(true);

    canal.chegar({ type: "sala:comandos", code: "MURAL", bots: BOTS });
    expect(useCommands.getState().listas.MURAL).toEqual(BOTS);
    expect(useCommands.getState().carregando.MURAL).toBe(false);
  });

  it("asks again each time it is opened (the list changes when a bot connects)", () => {
    pedirComandos("MURAL");
    canal.chegar({ type: "sala:comandos", code: "MURAL", bots: BOTS });
    pedirComandos("MURAL");
    expect(canal.enviadas).toHaveLength(2);
  });

  it("sends a request made before the connection when it opens", () => {
    desligar();
    canal.enviadas.length = 0;
    pedirComandos("MURAL");
    expect(canal.enviadas).toHaveLength(0);
    desligar = ligarComandos({ canal });
    expect(canal.enviadas).toEqual([{ type: "sala:comandos", code: "MURAL" }]);
  });

  it("no room or no connection, sends nothing", () => {
    pedirComandos("");
    expect(canal.enviadas).toHaveLength(0);
    desligar();
    pedirComandos("MURAL");
    expect(canal.enviadas).toHaveLength(0);
    desligar = ligarComandos({ canal });
  });

  it("a deleted room takes the commands with it", () => {
    canal.chegar({ type: "sala:comandos", code: "MURAL", bots: BOTS });
    canal.chegar({ type: "sala-apagada", code: "MURAL", message: "" });
    expect(useCommands.getState().listas.MURAL).toBeUndefined();
  });

  it("logging out of your account forgets everything", () => {
    canal.chegar({ type: "sala:comandos", code: "MURAL", bots: BOTS });
    useCommands.getState().limpar();
    expect(useCommands.getState().listas).toEqual({});
  });
});
