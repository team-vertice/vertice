// Bot commands on the client: ask the server, save by room and forget
// when the room disappears. The dummy channel imitates the signaling socket.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { useComandos } from "@/stores/commands";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";
import { ligarComandos, pedirComandos } from "./commands";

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

const BOTS = [
  {
    id: "b1",
    usuario: "musica",
    exibicao: "Música",
    prefixo: "!",
    comandos: [{ nome: "tocar", descricao: "toca uma faixa" }],
  },
];

describe("comandos dos bots do canal", () => {
  let canal: ReturnType<typeof canalFalso>;
  let desligar: () => void;

  beforeAll(() => {
    canal = canalFalso();
    desligar = ligarComandos({ canal });
  });
  beforeEach(() => {
    canal.enviadas.length = 0;
    useComandos.setState({ listas: {}, carregando: {} });
  });

  it("pede e guarda a resposta", () => {
    pedirComandos("MURAL");
    expect(canal.enviadas).toEqual([{ type: "sala:comandos", code: "MURAL" }]);
    expect(useComandos.getState().carregando.MURAL).toBe(true);

    canal.chegar({ type: "sala:comandos", code: "MURAL", bots: BOTS });
    expect(useComandos.getState().listas.MURAL).toEqual(BOTS);
    expect(useComandos.getState().carregando.MURAL).toBe(false);
  });

  it("pede de novo a cada abertura (a lista muda quando um bot conecta)", () => {
    pedirComandos("MURAL");
    canal.chegar({ type: "sala:comandos", code: "MURAL", bots: BOTS });
    pedirComandos("MURAL");
    expect(canal.enviadas).toHaveLength(2);
  });

  it("sem sala ou sem ligação, não manda nada", () => {
    pedirComandos("");
    expect(canal.enviadas).toHaveLength(0);
    desligar();
    pedirComandos("MURAL");
    expect(canal.enviadas).toHaveLength(0);
    desligar = ligarComandos({ canal });
  });

  it("a sala apagada leva os comandos junto", () => {
    canal.chegar({ type: "sala:comandos", code: "MURAL", bots: BOTS });
    canal.chegar({ type: "sala-apagada", code: "MURAL", message: "" });
    expect(useComandos.getState().listas.MURAL).toBeUndefined();
  });

  it("sair da conta esquece tudo", () => {
    canal.chegar({ type: "sala:comandos", code: "MURAL", bots: BOTS });
    useComandos.getState().limpar();
    expect(useComandos.getState().listas).toEqual({});
  });
});
