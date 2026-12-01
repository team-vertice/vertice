import { afterEach, describe, expect, it, vi } from "vitest";

// A fake audio context: what matters here is what is sought.
const contexto = vi.hoisted(() => ({
  decodeAudioData: vi.fn(async () => ({ duration: 1 })),
  createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
  createBufferSource: () => ({ connect: () => {}, start: () => {}, buffer: null }),
}));
vi.mock("./graph", () => ({ getContext: () => contexto, getMaster: () => ({}) }));

describe("sound notices", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("only searches for files that exist: no assets/sounds/undefined", async () => {
    const search = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", search);
    const { playNotice } = await import("./notices");
    await playNotice("deafened", true);
    const requests = search.mock.calls.map(([url]) => String(url));
    expect(requests).toEqual(["assets/sounds/daefen.mp3"]);
  });

  it("plays the move file when someone is moved between rooms", async () => {
    const search = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", search);
    const { playNotice } = await import("./notices");
    await playNotice("moved", true);
    const requests = search.mock.calls.map(([url]) => String(url));
    expect(requests).toEqual(["assets/sounds/move.mp3"]);
  });

  it("uses the files for turning on when the action is unmute/undeafen", async () => {
    const search = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", search);
    const { playNotice } = await import("./notices");
    await playNotice("microphone", true, true);
    await playNotice("deafened", true, true);
    const requests = search.mock.calls.map(([url]) => String(url));
    expect(requests).toEqual([
      "assets/sounds/unmute.mp3",
      "assets/sounds/undaefen.mp3",
    ]);
  });

  it("uses the mute file when the microphone is turned off", async () => {
    const search = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", search);
    const { playNotice } = await import("./notices");
    await playNotice("microphone", true, false);
    const requests = search.mock.calls.map(([url]) => String(url));
    expect(requests).toEqual(["assets/sounds/mute.mp3"]);
  });
});
