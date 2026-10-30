import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUDIO } from "@/config";
import { EU, esquecerQuemFalava, quemEstaFalando } from "./speech";

const nivelRemoto = vi.hoisted(() => ({ valor: 0 }));
const microfone = vi.hoisted(() => ({ nivel: 0, portao: 1 }));

vi.mock("./graph", () => ({ nivelDaVozDe: () => nivelRemoto.valor }));
vi.mock("./microphone", () => ({
  nivelDoMicrofone: () => microfone.nivel,
  cadeiaAplicada: () => ({ ganho: 1, portao: microfone.portao, limiar: 0 }),
}));

const alto = AUDIO.limiarDeFala * 2;

describe("who is speaking", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    esquecerQuemFalava();
    nivelRemoto.valor = 0;
    microfone.nivel = 0;
    microfone.portao = 1;
  });
  afterEach(() => vi.useRealTimers());

  it("silence doesn’t mark anyone", () => {
    expect(quemEstaFalando(["ana"], true).size).toBe(0);
  });

  it("marks those who cross the threshold", () => {
    nivelRemoto.valor = alto;
    expect(quemEstaFalando(["ana"], true).has("ana")).toBe(true);
  });

  it("hold the mark between syllables", () => {
    nivelRemoto.valor = alto;
    quemEstaFalando(["ana"], true);
    nivelRemoto.valor = 0;
    vi.advanceTimersByTime(AUDIO.esperaDaFala - 50);
    expect(quemEstaFalando(["ana"], true).has("ana")).toBe(true);
  });

  it("deletes the mark after silence", () => {
    nivelRemoto.valor = alto;
    quemEstaFalando(["ana"], true);
    nivelRemoto.valor = 0;
    vi.advanceTimersByTime(AUDIO.esperaDaFala + 50);
    expect(quemEstaFalando(["ana"], true).has("ana")).toBe(false);
  });

  it("with the microphone closed I never appear speaking", () => {
    microfone.nivel = alto;
    expect(quemEstaFalando([], false).has(EU)).toBe(false);
  });

  it("with the gate closed neither can I: no one is listening to me", () => {
    microfone.nivel = alto;
    microfone.portao = 0;
    expect(quemEstaFalando([], true).has(EU)).toBe(false);
  });

  it("with the microphone open and sound, I appear", () => {
    microfone.nivel = alto;
    expect(quemEstaFalando([], true).has(EU)).toBe(true);
  });

  it("closing the microphone deletes the mark instantly, without waiting", () => {
    microfone.nivel = alto;
    quemEstaFalando([], true);
    expect(quemEstaFalando([], false).has(EU)).toBe(false);
  });

  it("forget who left the room", () => {
    nivelRemoto.valor = alto;
    quemEstaFalando(["ana"], true);
    nivelRemoto.valor = 0;
    expect(quemEstaFalando([], true).size).toBe(0);
  });
});
