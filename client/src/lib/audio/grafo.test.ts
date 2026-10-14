import { afterEach, describe, expect, it, vi } from "vitest";

// Só o bastante de Web Audio para saber o que chega ao destino.
class NoFalso {
  ligacoes: unknown[] = [];
  connect(destino: unknown) {
    this.ligacoes.push(destino);
    return destino;
  }
  disconnect() {}
}

class ContextoFalso {
  state = "running";
  sampleRate = 48000;
  destination = new NoFalso();
  constantes: (NoFalso & { offset: { value: number }; iniciada: boolean })[] =
    [];
  createGain() {
    return Object.assign(new NoFalso(), { gain: { value: 1 } });
  }
  createConstantSource() {
    const no = Object.assign(new NoFalso(), {
      offset: { value: 1 },
      iniciada: false,
      start() {
        no.iniciada = true;
      },
    });
    this.constantes.push(no);
    return no;
  }
  sinkId = "";
  /** Dispositivos que "existem": os outros falham como no Chromium. */
  static saidasExistentes = new Set(["", "fone"]);
  setSinkId(id: string) {
    if (!ContextoFalso.saidasExistentes.has(id))
      return Promise.reject(new DOMException("sem dispositivo", "NotFoundError"));
    this.sinkId = id;
    return Promise.resolve();
  }
  resume() {
    return Promise.resolve();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("grafo de reprodução", () => {
  it("nunca entrega silêncio absoluto ao destino, mesmo surdo", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./grafo");
    grafo.definirVolumeGeral(1, true);

    const contexto = grafo.obterContexto() as unknown as ContextoFalso;

    // Com zeros exatos por 30 s o Chromium troca a saída real por uma movida
    // a timer, e tudo que este contexto manda para o WebRTC passa a picotar.
    const piso = contexto.constantes.find((no) =>
      no.ligacoes.includes(contexto.destination),
    );
    expect(piso?.iniciada).toBe(true);
    expect(piso?.offset.value).toBeGreaterThan(0);
    expect(piso?.offset.value).toBeLessThan(1e-6);
  });

  it("toca na saída escolhida, mesmo escolhida antes de o contexto existir", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./grafo");
    await grafo.definirSaida("fone");
    const contexto = grafo.obterContexto() as unknown as ContextoFalso;
    await Promise.resolve();
    expect(contexto.sinkId).toBe("fone");
  });

  it("troca de saída com o contexto já tocando", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./grafo");
    const contexto = grafo.obterContexto() as unknown as ContextoFalso;
    expect(await grafo.definirSaida("fone")).toBe(true);
    expect(contexto.sinkId).toBe("fone");
  });

  it("volta ao padrão quando a saída escolhida não existe mais", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./grafo");
    const contexto = grafo.obterContexto() as unknown as ContextoFalso;
    await grafo.definirSaida("fone");
    expect(await grafo.definirSaida("fone-desplugado")).toBe(false);
    expect(contexto.sinkId).toBe("");
  });

  it("surdo cala as vozes, mas o volume geral (e os avisos) continuam", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./grafo");
    grafo.obterContexto();
    grafo.definirVolumeGeral(0.8, true);
    // Os avisos tocam no master: é por isso que o som de ficar surdo se ouve.
    expect(grafo.obterMaster()?.gain.value).toBe(0.8);
    expect(grafo.obterVozes()?.gain.value).toBe(0);
    grafo.definirVolumeGeral(0.8, false);
    expect(grafo.obterVozes()?.gain.value).toBe(1);
  });

  it("surdo antes de existir o contexto já nasce com as vozes caladas", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./grafo");
    grafo.definirVolumeGeral(1.2, true);
    grafo.obterContexto();
    expect(grafo.obterMaster()?.gain.value).toBe(1.2);
    expect(grafo.obterVozes()?.gain.value).toBe(0);
    expect((grafo.obterVozes() as unknown as { ligacoes: unknown[] }).ligacoes).toContain(grafo.obterMaster());
  });
});
