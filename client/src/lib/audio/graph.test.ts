import { afterEach, describe, expect, it, vi } from "vitest";

// Just enough Web Audio to know what arrives at the destination.
class FakeNode {
  connections: unknown[] = [];
  connect(destination: unknown) {
    this.connections.push(destination);
    return destination;
  }
  disconnect() {}
}

class FakeContext {
  state = "running";
  sampleRate = 48000;
  destination = new FakeNode();
  constants: (FakeNode & { offset: { value: number }; started: boolean })[] =
    [];
  createGain() {
    return Object.assign(new FakeNode(), { gain: { value: 1 } });
  }
  createConstantSource() {
    const node = Object.assign(new FakeNode(), {
      offset: { value: 1 },
      started: false,
      start() {
        node.started = true;
      },
    });
    this.constants.push(node);
    return node;
  }
  sinkId = "";
  /**
 * Devices that "exist": the others fail like in Chromium.
 */
  static existingOutputs = new Set(["", "headphones"]);
  setSinkId(id: string) {
    if (!FakeContext.existingOutputs.has(id))
      return Promise.reject(new DOMException("no device", "NotFoundError"));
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
    vi.stubGlobal("AudioContext", FakeContext);
    const graph = await import("./graph");
    graph.setMasterVolume(1, true);

    const context = graph.getContext() as unknown as FakeContext;

    // With exact zeros for 30 s, Chromium swaps the real output for one driven by
    // the timer, and everything that this context sends to WebRTC starts to shred.
    const floor = context.constants.find((node) =>
      node.connections.includes(context.destination),
    );
    expect(floor?.started).toBe(true);
    expect(floor?.offset.value).toBeGreaterThan(0);
    expect(floor?.offset.value).toBeLessThan(1e-6);
  });

  it("plays the chosen output, even chosen before the context exists", async () => {
    vi.stubGlobal("AudioContext", FakeContext);
    const graph = await import("./graph");
    await graph.setOutput("headphones");
    const context = graph.getContext() as unknown as FakeContext;
    await Promise.resolve();
    expect(context.sinkId).toBe("headphones");
  });

  it("switching output with the context already playing", async () => {
    vi.stubGlobal("AudioContext", FakeContext);
    const graph = await import("./graph");
    const context = graph.getContext() as unknown as FakeContext;
    expect(await graph.setOutput("headphones")).toBe(true);
    expect(context.sinkId).toBe("headphones");
  });

  it("returns to default when the chosen output no longer exists", async () => {
    vi.stubGlobal("AudioContext", FakeContext);
    const graph = await import("./graph");
    const context = graph.getContext() as unknown as FakeContext;
    await graph.setOutput("headphones");
    expect(await graph.setOutput("headphones-unplugged")).toBe(false);
    expect(context.sinkId).toBe("");
  });

  it("deafened silences the voices, but the general volume (and the warnings) continue", async () => {
    vi.stubGlobal("AudioContext", FakeContext);
    const graph = await import("./graph");
    graph.getContext();
    graph.setMasterVolume(0.8, true);
    // Warnings play on the master: that's why the sound of going deafened is heard.
    expect(graph.getMaster()?.gain.value).toBe(0.8);
    expect(graph.getVoices()?.gain.value).toBe(0);
    graph.setMasterVolume(0.8, false);
    expect(graph.getVoices()?.gain.value).toBe(1);
  });

  it("a deafened user starts with voices muted before the context exists", async () => {
    vi.stubGlobal("AudioContext", FakeContext);
    const graph = await import("./graph");
    graph.setMasterVolume(1.2, true);
    graph.getContext();
    expect(graph.getMaster()?.gain.value).toBe(1.2);
    expect(graph.getVoices()?.gain.value).toBe(0);
    expect((graph.getVoices() as unknown as { connections: unknown[] }).connections).toContain(graph.getMaster());
  });
});
