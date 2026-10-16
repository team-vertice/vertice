import { afterEach, describe, expect, it, vi } from "vitest";

// Um contexto de áudio de mentira: o que interessa aqui é o que é buscado.
const contexto = vi.hoisted(() => ({
  decodeAudioData: vi.fn(async () => ({ duration: 1 })),
  createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
  createBufferSource: () => ({ connect: () => {}, start: () => {}, buffer: null }),
}));
vi.mock("./grafo", () => ({ obterContexto: () => contexto, obterMaster: () => ({}) }));

describe("avisos sonoros", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("só busca arquivos que existem: nada de assets/sounds/undefined", async () => {
    const buscar = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", buscar);
    const { tocarAviso } = await import("./avisos");
    await tocarAviso("surdez", true);
    const pedidos = buscar.mock.calls.map(([url]) => String(url));
    expect(pedidos).toEqual(["assets/sounds/daefen.mp3"]);
  });
});
