// The mix-minus worklet running for real, fed with synthetic signals
// that imitate Windows loopback: what the app plays comes back in the capture as
// digital copy, delayed and with another volume, added to the sound of others
// programas.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { estimateEchoPath } from "./echoEstimator";

interface Relatorio {
  confiavel: boolean;
  ganho: number;
  atraso_ms: number;
  reducao_dB: number;
}

type Mensagem =
  | ({ tipo: "relatorio" } & Relatorio)
  | { tipo: "amostras"; capturado: Float32Array; referencia: Float32Array };

type Processador = {
  process(entradas: Float32Array[][], saidas: Float32Array[][]): boolean;
  port: {
    postMessage(dado: Mensagem, transferir?: unknown[]): void;
    onmessage: ((evento: { data: unknown }) => void) | null;
  };
};

const TAXA = 48000;
const QUADRO = 128;
let MixMinus: new () => Processador;

beforeAll(async () => {
  vi.stubGlobal("sampleRate", TAXA);
  vi.stubGlobal(
    "AudioWorkletProcessor",
    class {
      port = { postMessage: (_: Mensagem) => {}, onmessage: null };
    },
  );
  vi.stubGlobal("registerProcessor", (_: string, classe: typeof MixMinus) => {
    MixMinus = classe;
  });
  // @ts-expect-error -- plain JS worklet module, without types
  await import("../../../public/mix-minus.js");
});

/**
 * Deterministic generator, so the test does not depend on luck.
 */
function ruido(semente: number) {
  let state = semente;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

/**
 * Rotate the canceller by `segundos`. The "voice" (reference) speaks in phrases of
 * 1.2 s with pauses of 0.8 s — real speech has a pause, and it was there that the
 * canceller forgot the echo. The background music is a continuous tone.
 */
function simular(
  segundos: number,
  {
    atraso_ms = 58.7,
    ganho = 0.343,
    tomReferencia = false,
  }: { atraso_ms?: number; ganho?: number; tomReferencia?: boolean } = {},
) {
  const mix = new MixMinus();
  const relatorios: Relatorio[] = [];
  // The same back and forth that protection.ts does in the app: sample for the estimator, and the
  // echo path back to the worklet.
  mix.port.postMessage = (dado) => {
    if (dado.tipo === "relatorio") relatorios.push(dado);
    else {
      const path = estimateEchoPath(dado.capturado, dado.referencia, TAXA);
      mix.port.onmessage?.({
        data: {
          tipo: "caminho",
          ...(path
            ? {
                atraso: path.delay,
                ganho: path.gain,
                confianca: path.confidence,
              }
            : { atraso: 0, ganho: 0, confianca: 0 }),
        },
      });
    }
  };

  const atrasoExato = (atraso_ms / 1000) * TAXA;
  const atraso = tomReferencia ? atrasoExato : Math.round(atrasoExato);
  const total = segundos * TAXA;
  const voice = new Float32Array(total + Math.ceil(atraso));
  const sorteio = ruido(7);
  for (let n = 0; n < total; n += 1)
    voice[n] = tomReferencia
      ? 0.2 * Math.sin((2 * Math.PI * 880 * n) / TAXA)
      : n % (2 * TAXA) < 1.2 * TAXA
        ? 0.2 * sorteio()
        : 0;

  // Energy of the echo that entered versus that of what was left at the exit. The music is
  // known, then what is left is exactly less music output.
  let ecoAntes = 0;
  let ecoDepois = 0;
  let musicaAntes = 0;
  let musicaDepois = 0;

  for (let start = 0; start < total; start += QUADRO) {
    const capE = new Float32Array(QUADRO);
    const capD = new Float32Array(QUADRO);
    const refE = new Float32Array(QUADRO);
    const refD = new Float32Array(QUADRO);
    const musica = new Float32Array(QUADRO);
    for (let i = 0; i < QUADRO; i += 1) {
      const n = start + i;
      const tom = 0.3 * Math.sin((2 * Math.PI * 440 * n) / TAXA);
      musica[i] = tom;
      const indiceEco = n - atraso;
      const baseEco = Math.floor(indiceEco);
      const fracaoEco = indiceEco - baseEco;
      const eco =
        baseEco >= 0
          ? ganho *
            (voice[baseEco]! * (1 - fracaoEco) +
              voice[baseEco + 1]! * fracaoEco)
          : 0;
      capE[i] = capD[i] = tom + eco;
      refE[i] = refD[i] = voice[n]!;
    }
    const saidaE = new Float32Array(QUADRO);
    const saidaD = new Float32Array(QUADRO);
    mix.process([[capE, capD, refE, refD]], [[saidaE, saidaD]]);

    // It only measures the second half: the first is the time to learn.
    if (start < total / 2) continue;
    for (let i = 0; i < QUADRO; i += 1) {
      const tom = musica[i]!;
      const eco = capE[i]! - tom;
      ecoAntes += eco * eco;
      ecoDepois += (saidaE[i]! - tom) ** 2;
      musicaAntes += tom * tom;
      musicaDepois += saidaE[i]! * tom;
    }
  }
  return {
    relatorios,
    supressao_dB: 10 * Math.log10(ecoAntes / (ecoDepois || 1e-30)),
    // Projection of the output onto the music: 1 = passed completely.
    musica: musicaDepois / musicaAntes,
  };
}

describe("mix-minus", () => {
  it("removes the call's voice from capture, even with pauses in speech", () => {
    const { supressao_dB } = simular(16);
    expect(supressao_dB).toBeGreaterThan(30);
  });

  it("remains reliable during pauses, and reports echo reduction", () => {
    const { relatorios } = simular(16);
    const finais = relatorios.slice(-6);
    expect(finais.every((r) => r.confiavel)).toBe(true);
    // The ruler that dispenses with the gate: with the music loud in the mix, measure the
    // total energy gave ~0 dB even canceling.
    expect(Math.min(...finais.map((r) => r.reducao_dB))).toBeGreaterThanOrEqual(10);
    for (const r of finais) expect(r.atraso_ms).toBeCloseTo(58.7, 0);
  });

  it("cancels loopback with the delay observed on Windows", () => {
    const { relatorios, supressao_dB } = simular(16, { atraso_ms: 147 });
    const finais = relatorios.slice(-6);
    expect(supressao_dB).toBeGreaterThan(30);
    expect(finais.every((r) => r.confiavel)).toBe(true);
    expect(Math.min(...finais.map((r) => r.reducao_dB))).toBeGreaterThanOrEqual(10);
    for (const r of finais) expect(r.atraso_ms).toBeCloseTo(147, 0);
  });

  it("cancels a continuous call tone without amplifying it", () => {
    const resultado = simular(8, {
      atraso_ms: 0.7,
      ganho: 0.08,
      tomReferencia: true,
    });
    expect(resultado.supressao_dB).toBeGreaterThan(30);
  });

  it("does not affect the sound of other programs", () => {
    const { musica } = simular(16);
    expect(musica).toBeCloseTo(1, 2);
  });
});
