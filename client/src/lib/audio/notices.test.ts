import { afterEach, describe, expect, it, vi } from "vitest";

// A fake audio context: what matters here is what is sought.
const contexto = vi.hoisted(() => ({
  decodeAudioData: vi.fn(async () => ({ duration: 1 })),
  createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
  createBufferSource: () => ({ connect: () => {}, start: () => {}, buffer: null }),
}));
vi.mock("./graph", () => ({ getContext: () => contexto, getMaster: () => ({}) }));

describe("avisos sonoros", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("only searches for files that exist: no assets/sounds/undefined", async () => {
    const search = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", search);
    const { tocarAviso } = await import("./notices");
    await tocarAviso("surdez", true);
    const pedidos = search.mock.calls.map(([url]) => String(url));
    expect(pedidos).toEqual(["assets/sounds/daefen.mp3"]);
  });

  it("plays the move file when someone is moved between rooms", async () => {
    const search = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", search);
    const { tocarAviso } = await import("./notices");
    await tocarAviso("moveu", true);
    const pedidos = search.mock.calls.map(([url]) => String(url));
    expect(pedidos).toEqual(["assets/sounds/move.mp3"]);
  });

  it("uses the files for turning on when the action is unmute/undeafen", async () => {
    const search = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", search);
    const { tocarAviso } = await import("./notices");
    await tocarAviso("microfone", true, true);
    await tocarAviso("surdez", true, true);
    const pedidos = search.mock.calls.map(([url]) => String(url));
    expect(pedidos).toEqual([
      "assets/sounds/unmute.mp3",
      "assets/sounds/undaefen.mp3",
    ]);
  });

  it("uses the mute file when the microphone is turned off", async () => {
    const search = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", search);
    const { tocarAviso } = await import("./notices");
    await tocarAviso("microfone", true, false);
    const pedidos = search.mock.calls.map(([url]) => String(url));
    expect(pedidos).toEqual(["assets/sounds/mute.mp3"]);
  });
});
