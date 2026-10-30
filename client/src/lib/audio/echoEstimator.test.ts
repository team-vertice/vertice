import { describe, expect, it } from "vitest";
import { estimarCaminhoDoEco, fft } from "./echoEstimator";

function ruido(semente: number) {
  let state = semente;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

/**
 * Synthetic voice: noise in sentences, with a pause in the middle.
 */
function cena(n: number, atraso: number, ganho: number, musica = 0.3) {
  const sorteio = ruido(3);
  const referencia = new Float32Array(n);
  for (let i = 0; i < n; i += 1)
    referencia[i] = i % 48000 < 30000 ? 0.2 * sorteio() : 0;
  const capturado = new Float32Array(n);
  for (let i = 0; i < n; i += 1)
    capturado[i] =
      musica * Math.sin((2 * Math.PI * 440 * i) / 48000) +
      (i >= atraso ? ganho * referencia[i - atraso]! : 0);
  return { capturado, referencia };
}

describe("fft", () => {
  it("ida e volta devolve o sinal", () => {
    const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i) + i / 10);
    const original = Float64Array.from(re);
    const im = new Float64Array(64);
    fft(re, im);
    fft(re, im, true);
    for (let i = 0; i < 64; i += 1) expect(re[i]).toBeCloseTo(original[i]!, 9);
  });
});

describe("estimarCaminhoDoEco", () => {
  it("finds delay and gain with music dominating capture", () => {
    const { capturado, referencia } = cena(65536, 2818, 0.343);
    const caminho = estimarCaminhoDoEco(capturado, referencia, 48000);
    expect(caminho?.atraso).toBe(2818);
    // The music correlates somewhat with the voice in a finite window: few per
    // error rate, which still removes ~30 dB from the echo and the worklet refines it later.
    expect(Math.abs((caminho?.ganho ?? 0) / 0.343 - 1)).toBeLessThan(0.05);
    expect(caminho?.confianca).toBeGreaterThan(6);
  });

  it("acha atrasos longos, perto de meio segundo", () => {
    const { capturado, referencia } = cena(65536, 22000, 0.5);
    expect(estimarCaminhoDoEco(capturado, referencia, 48000)?.atraso).toBe(22000);
  });

  it("does not create an echo when the capture does not have our sound", () => {
    const { capturado, referencia } = cena(65536, 2818, 0);
    const caminho = estimarCaminhoDoEco(capturado, referencia, 48000);
    expect(caminho?.confianca ?? 0).toBeLessThan(6);
  });

  it("with the reference silent there is nothing to estimate", () => {
    const capturado = cena(65536, 0, 0).capturado;
    expect(estimarCaminhoDoEco(capturado, new Float32Array(65536), 48000)).toBeNull();
  });
});
