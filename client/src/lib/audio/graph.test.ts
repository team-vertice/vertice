import { afterEach, describe, expect, it, vi } from "vitest";

// Just enough Web Audio to know what arrives at the destination.
class NoFalso {
  ligacoes: unknown[] = [];
  connect(destination: unknown) {
    this.ligacoes.push(destination);
    return destination;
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
  /**
 * Devices that "exist": the others fail like in Chromium.
 */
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

describe("playback graph", () => {
  it("never delivers absolute silence to the destination, even a deafened user", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./graph");
    grafo.definirVolumeGeral(1, true);

    const contexto = grafo.obterContexto() as unknown as ContextoFalso;

    // With exact zeros for 30 s, Chromium swaps the real output for a moved one
    // the timer, and everything that this context sends to WebRTC starts to shred.
    const piso = contexto.constantes.find((no) =>
      no.ligacoes.includes(contexto.destination),
    );
    expect(piso?.iniciada).toBe(true);
    expect(piso?.offset.value).toBeGreaterThan(0);
    expect(piso?.offset.value).toBeLessThan(1e-6);
  });

  it("plays the chosen output, even chosen before the context exists", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./graph");
    await grafo.definirSaida("fone");
    const contexto = grafo.obterContexto() as unknown as ContextoFalso;
    await Promise.resolve();
    expect(contexto.sinkId).toBe("fone");
  });

  it("switching output with the context already playing", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./graph");
    const contexto = grafo.obterContexto() as unknown as ContextoFalso;
    expect(await grafo.definirSaida("fone")).toBe(true);
    expect(contexto.sinkId).toBe("fone");
  });

  it("returns to default when the chosen output no longer exists", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./graph");
    const contexto = grafo.obterContexto() as unknown as ContextoFalso;
    await grafo.definirSaida("fone");
    expect(await grafo.definirSaida("fone-desplugado")).toBe(false);
    expect(contexto.sinkId).toBe("");
  });

  it("surdo cala as vozes, mas o volume geral (e os avisos) continuam", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./graph");
    grafo.obterContexto();
    grafo.definirVolumeGeral(0.8, true);
    // Warnings play on the master: that's why the sound of going deafened is heard.
    expect(grafo.obterMaster()?.gain.value).toBe(0.8);
    expect(grafo.obterVozes()?.gain.value).toBe(0);
    grafo.definirVolumeGeral(0.8, false);
    expect(grafo.obterVozes()?.gain.value).toBe(1);
  });

  it("a deafened user starts with voices muted before the context exists", async () => {
    vi.stubGlobal("AudioContext", ContextoFalso);
    const grafo = await import("./graph");
    grafo.definirVolumeGeral(1.2, true);
    grafo.obterContexto();
    expect(grafo.obterMaster()?.gain.value).toBe(1.2);
    expect(grafo.obterVozes()?.gain.value).toBe(0);
    expect((grafo.obterVozes() as unknown as { ligacoes: unknown[] }).ligacoes).toContain(grafo.obterMaster());
  });
});
