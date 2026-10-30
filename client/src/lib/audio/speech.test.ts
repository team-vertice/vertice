import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUDIO } from "@/config";
import { SELF, forgetSpeaker, whoIsSpeaking } from "./speech";

const nivelRemoto = vi.hoisted(() => ({ valor: 0 }));
const microfone = vi.hoisted(() => ({ nivel: 0, portao: 1 }));

vi.mock("./graph", () => ({ voiceLevelOf: () => nivelRemoto.valor }));
vi.mock("./microphone", () => ({
  microphoneLevel: () => microfone.nivel,
  appliedChain: () => ({ ganho: 1, portao: microfone.portao, limiar: 0 }),
}));

const alto = AUDIO.limiarDeFala * 2;

describe("who is speaking", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    forgetSpeaker();
    nivelRemoto.valor = 0;
    microfone.nivel = 0;
    microfone.portao = 1;
  });
  afterEach(() => vi.useRealTimers());

  it("silence doesn’t mark anyone", () => {
    expect(whoIsSpeaking(["ana"], true).size).toBe(0);
  });

  it("marks those who cross the threshold", () => {
    nivelRemoto.valor = alto;
    expect(whoIsSpeaking(["ana"], true).has("ana")).toBe(true);
  });

  it("hold the mark between syllables", () => {
    nivelRemoto.valor = alto;
    whoIsSpeaking(["ana"], true);
    nivelRemoto.valor = 0;
    vi.advanceTimersByTime(AUDIO.esperaDaFala - 50);
    expect(whoIsSpeaking(["ana"], true).has("ana")).toBe(true);
  });

  it("deletes the mark after silence", () => {
    nivelRemoto.valor = alto;
    whoIsSpeaking(["ana"], true);
    nivelRemoto.valor = 0;
    vi.advanceTimersByTime(AUDIO.esperaDaFala + 50);
    expect(whoIsSpeaking(["ana"], true).has("ana")).toBe(false);
  });

  it("with the microphone closed I never appear speaking", () => {
    microfone.nivel = alto;
    expect(whoIsSpeaking([], false).has(SELF)).toBe(false);
  });

  it("with the gate closed neither can I: no one is listening to me", () => {
    microfone.nivel = alto;
    microfone.portao = 0;
    expect(whoIsSpeaking([], true).has(SELF)).toBe(false);
  });

  it("with the microphone open and sound, I appear", () => {
    microfone.nivel = alto;
    expect(whoIsSpeaking([], true).has(SELF)).toBe(true);
  });

  it("closing the microphone deletes the mark instantly, without waiting", () => {
    microfone.nivel = alto;
    whoIsSpeaking([], true);
    expect(whoIsSpeaking([], false).has(SELF)).toBe(false);
  });

  it("forget who left the room", () => {
    nivelRemoto.valor = alto;
    whoIsSpeaking(["ana"], true);
    nivelRemoto.valor = 0;
    expect(whoIsSpeaking([], true).size).toBe(0);
  });
});
