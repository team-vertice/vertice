import { afterEach, describe, expect, it, vi } from "vitest";

// A fake audio context: what matters here is what is sought.
const contexto = vi.hoisted(() => ({
  decodeAudioData: vi.fn(async () => ({ duration: 1 })),
  createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
  createBufferSource: () => ({ connect: () => {}, start: () => {}, buffer: null }),
}));
vi.mock("./graph", () => ({ obterContexto: () => contexto, obterMaster: () => ({}) }));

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
});
