import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONEXAO } from "@/config";
import { ClienteDeSinalizacao } from "./client";

type Ouvinte = (evento: unknown) => void;

const socket = (indice: number) => {
  const instancia = FakeWebSocket.instances[indice];
  if (!instancia) throw new Error(`socket ${indice} was not created`);
  return instancia;
};

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];
  private ouvintes = new Map<string, Set<Ouvinte>>();

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(tipo: string, ouvinte: Ouvinte) {
    const lista = this.ouvintes.get(tipo) ?? new Set<Ouvinte>();
    lista.add(ouvinte);
    this.ouvintes.set(tipo, lista);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close");
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.emit("open");
  }

  fail() {
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close");
  }

  receive(payload: unknown) {
    if (this.readyState !== FakeWebSocket.OPEN) return;
    this.emit("message", { data: JSON.stringify(payload) });
  }

  private emit(tipo: string, evento: unknown = {}) {
    for (const ouvinte of this.ouvintes.get(tipo) ?? []) ouvinte(evento);
  }
}

describe("ClienteDeSinalizacao reconnect", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("doubles the wait between failed attempts", () => {
    const cliente = new ClienteDeSinalizacao();
    cliente.conectar();
    socket(0).open();

    socket(0).fail();
    vi.advanceTimersByTime(CONEXAO.esperaParaReconectar - 1);
    expect(FakeWebSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(2);

    socket(1).fail();
    vi.advanceTimersByTime(CONEXAO.esperaParaReconectar * 2 - 1);
    expect(FakeWebSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(3);

    cliente.fechar();
  });

  it("keeps the session token after giving up so retry can authenticate", () => {
    const cliente = new ClienteDeSinalizacao();
    cliente.token = "jwt";
    cliente.conectar();
    socket(0).open();
    socket(0).fail();

    vi.advanceTimersByTime(CONEXAO.limiteParaDesistir);

    expect(cliente.estado.desistiu).toBe(true);
    expect(cliente.estado.reconectando).toBe(false);
    expect(cliente.token).toBe("jwt");
    cliente.fechar();
  });

  it("retries immediately, without duplicating the pending attempt", () => {
    const cliente = new ClienteDeSinalizacao();
    cliente.conectar();
    socket(0).open();
    socket(0).fail();

    vi.advanceTimersByTime(CONEXAO.esperaParaReconectar / 2);
    expect(FakeWebSocket.instances).toHaveLength(1);

    cliente.reconectarAgora();
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(cliente.estado.reconectando).toBe(true);
    expect(cliente.estado.desistiu).toBe(false);

    // The timer that was pending must not open a third socket.
    vi.advanceTimersByTime(CONEXAO.esperaMaximaParaReconectar);
    expect(FakeWebSocket.instances).toHaveLength(2);

    cliente.fechar();
  });

  it("resumes silently after the app comes back from the background", () => {
    const cliente = new ClienteDeSinalizacao();
    cliente.conectar();
    socket(0).open();
    socket(0).fail();
    vi.advanceTimersByTime(CONEXAO.limiteParaDesistir);
    expect(cliente.estado.desistiu).toBe(true);

    const antes = FakeWebSocket.instances.length;
    cliente.retomarSilencioso();

    expect(FakeWebSocket.instances).toHaveLength(antes + 1);
    expect(cliente.estado.desistiu).toBe(false);
    expect(cliente.estado.reconectando).toBe(false);
    expect(cliente.estado.conectado).toBe(false);

    socket(antes).open();
    expect(cliente.estado.conectado).toBe(true);
    cliente.fechar();
  });

  it("warns about a silent server and takes it back when news arrives", () => {
    const cliente = new ClienteDeSinalizacao();
    cliente.conectar();
    socket(0).open();
    expect(cliente.estado.conectado).toBe(true);

    vi.advanceTimersByTime(CONEXAO.silencioParaAviso);
    expect(cliente.estado.reconectando).toBe(true);
    expect(cliente.estado.conectado).toBe(false);
    expect(cliente.estado.desistiu).toBe(false);

    socket(0).receive({ type: "eco", t: Date.now() });
    expect(cliente.estado.conectado).toBe(true);
    expect(cliente.estado.reconectando).toBe(false);

    cliente.fechar();
  });

  it("dismantles a connection that stayed silent past the limit", () => {
    const cliente = new ClienteDeSinalizacao();
    cliente.conectar();
    socket(0).open();

    vi.advanceTimersByTime(CONEXAO.silencioAceitavel);
    expect(cliente.estado.desistiu).toBe(true);
    expect(cliente.estado.reconectando).toBe(false);
    expect(socket(0).readyState).toBe(FakeWebSocket.CLOSED);

    cliente.fechar();
  });

  it("never opens a second socket while one is still connecting", () => {
    const cliente = new ClienteDeSinalizacao();
    cliente.conectar();
    cliente.conectar();
    expect(FakeWebSocket.instances).toHaveLength(1);
    cliente.fechar();
  });
});
