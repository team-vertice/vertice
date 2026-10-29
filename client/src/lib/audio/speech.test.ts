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

describe("quem está falando", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    esquecerQuemFalava();
    nivelRemoto.valor = 0;
    microfone.nivel = 0;
    microfone.portao = 1;
  });
  afterEach(() => vi.useRealTimers());

  it("silêncio não marca ninguém", () => {
    expect(quemEstaFalando(["ana"], true).size).toBe(0);
  });

  it("marca quem passa do limiar", () => {
    nivelRemoto.valor = alto;
    expect(quemEstaFalando(["ana"], true).has("ana")).toBe(true);
  });

  it("segura a marca entre as sílabas", () => {
    nivelRemoto.valor = alto;
    quemEstaFalando(["ana"], true);
    nivelRemoto.valor = 0;
    vi.advanceTimersByTime(AUDIO.esperaDaFala - 50);
    expect(quemEstaFalando(["ana"], true).has("ana")).toBe(true);
  });

  it("apaga a marca depois do silêncio", () => {
    nivelRemoto.valor = alto;
    quemEstaFalando(["ana"], true);
    nivelRemoto.valor = 0;
    vi.advanceTimersByTime(AUDIO.esperaDaFala + 50);
    expect(quemEstaFalando(["ana"], true).has("ana")).toBe(false);
  });

  it("com o microfone fechado eu nunca apareço falando", () => {
    microfone.nivel = alto;
    expect(quemEstaFalando([], false).has(EU)).toBe(false);
  });

  it("com o portão fechado eu também não: ninguém está me ouvindo", () => {
    microfone.nivel = alto;
    microfone.portao = 0;
    expect(quemEstaFalando([], true).has(EU)).toBe(false);
  });

  it("com o microfone aberto e som, eu apareço", () => {
    microfone.nivel = alto;
    expect(quemEstaFalando([], true).has(EU)).toBe(true);
  });

  it("fechar o microfone apaga a marca na hora, sem esperar", () => {
    microfone.nivel = alto;
    quemEstaFalando([], true);
    expect(quemEstaFalando([], false).has(EU)).toBe(false);
  });

  it("esquece quem saiu da sala", () => {
    nivelRemoto.valor = alto;
    quemEstaFalando(["ana"], true);
    nivelRemoto.valor = 0;
    expect(quemEstaFalando([], true).size).toBe(0);
  });
});
