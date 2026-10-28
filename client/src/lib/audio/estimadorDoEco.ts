// Where is the echo: how long does the sound the app plays take to return to the
// system capture, and with what gain.
//
// Roda no thread principal, a pedido do worklet do mix-minus: a busca precisa
// of FFTs of tens of thousands of points, and the audio thread cannot stop
// for that.
//
// GCC-PHAT, not simple correlation: capture is dominated by the sound of others
// programs, almost always low and tonal, and in simple correlation a home tone
// with any delay. Whitening the spectrum gives the same weight to each frequency,
// and the echo — a faithful copy of the reference in all of them — appears as a single peak.

/**
 * FFT radix-2 complex, in place. `re.length` must be power of 2.
 */
export function fft(re: Float64Array, im: Float64Array, inversa = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let tamanho = 2; tamanho <= n; tamanho <<= 1) {
    const angulo = ((inversa ? 2 : -2) * Math.PI) / tamanho;
    const passoRe = Math.cos(angulo);
    const passoIm = Math.sin(angulo);
    for (let inicio = 0; inicio < n; inicio += tamanho) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < tamanho / 2; k += 1) {
        const a = inicio + k;
        const b = a + tamanho / 2;
        const tRe = re[b]! * wRe - im[b]! * wIm;
        const tIm = re[b]! * wIm + im[b]! * wRe;
        re[b] = re[a]! - tRe;
        im[b] = im[a]! - tIm;
        re[a]! += tRe;
        im[a]! += tIm;
        const novoRe = wRe * passoRe - wIm * passoIm;
        wIm = wRe * passoIm + wIm * passoRe;
        wRe = novoRe;
      }
    }
  }
  if (inversa)
    for (let i = 0; i < n; i += 1) {
      re[i]! /= n;
      im[i]! /= n;
    }
}

export interface CaminhoDoEco {
  /**
 * In samples: capture repeats the reference this much later.
 */
  atraso: number;
  ganho: number;
  /**
 * Peak height over the rest of the correlation. Above ~6 is a real echo.
 */
  confianca: number;
}

/**
 * `capturado` and `referencia` are the same instants, side by side, with
 * length power of 2. Returns null if the reference is silent
 * — without our sound there is no echo to find.
 */
export function estimarCaminhoDoEco(
  capturado: Float32Array,
  referencia: Float32Array,
  taxa: number,
  atrasoMaximo_s = 0.5,
): CaminhoDoEco | null {
  const n = capturado.length;
  let energiaRef = 0;
  for (const v of referencia) energiaRef += v * v;
  if (energiaRef / n < 1e-7) return null;

  const cRe = Float64Array.from(capturado);
  const cIm = new Float64Array(n);
  const rRe = Float64Array.from(referencia);
  const rIm = new Float64Array(n);
  fft(cRe, cIm);
  fft(rRe, rIm);

  // C · conj(R), bleached. PHAT full (exponent 1) gives equal weight too
  // to frequencies where the reference has almost no sound, and there is only noise;
  // 0.7 is the usual compromise.
  for (let k = 0; k < n; k += 1) {
    const re = cRe[k]! * rRe[k]! + cIm[k]! * rIm[k]!;
    const im = cIm[k]! * rRe[k]! - cRe[k]! * rIm[k]!;
    const peso = 1 / ((re * re + im * im) ** 0.35 + 1e-12);
    cRe[k] = re * peso;
    cIm[k] = im * peso;
  }
  fft(cRe, cIm, true);

  // The correlation is circular: delays above n/2 would be negative.
  const limite = Math.min(Math.round(atrasoMaximo_s * taxa), n / 2);
  let atraso = 0;
  let pico = -Infinity;
  let soma = 0;
  for (let d = 0; d < limite; d += 1) {
    const valor = cRe[d]!;
    soma += Math.abs(valor);
    if (valor > pico) {
      pico = valor;
      atraso = d;
    }
  }
  // GCC-PHAT has equally high peaks every cycle for a tonal reference. Refine
  // locally against the original samples so a peak one phase alias away does
  // not make the subtraction amplify the tone instead of cancelling it.
  const janelaRefino = Math.round(0.0015 * taxa);
  const inicioRefino = Math.max(0, atraso - janelaRefino);
  const fimRefino = Math.min(limite - 1, atraso + janelaRefino);
  const primeiraAmostraRefino = fimRefino;
  const correlacaoEm = (d: number) => {
    let produtoLocal = 0;
    let energiaCapturada = 0;
    let energiaReferencia = 0;
    for (let i = primeiraAmostraRefino; i < n; i += 2) {
      const capturadoLocal = capturado[i]!;
      const referenciaLocal = referencia[i - d]!;
      produtoLocal += capturadoLocal * referenciaLocal;
      energiaCapturada += capturadoLocal * capturadoLocal;
      energiaReferencia += referenciaLocal * referenciaLocal;
    }
    return (
      produtoLocal /
      Math.sqrt(Math.max(energiaCapturada * energiaReferencia, 1e-30))
    );
  };
  let melhorCorrelacao = -Infinity;
  for (let d = inicioRefino; d <= fimRefino; d += 1) {
    const correlacao = correlacaoEm(d);
    if (correlacao > melhorCorrelacao) {
      melhorCorrelacao = correlacao;
      atraso = d;
    }
  }
  if (atraso > 0 && atraso < limite - 1) {
    const anterior = correlacaoEm(atraso - 1);
    const seguinte = correlacaoEm(atraso + 1);
    const divisor = anterior - 2 * melhorCorrelacao + seguinte;
    if (Math.abs(divisor) > 1e-12)
      atraso += Math.max(
        -0.5,
        Math.min(0.5, (0.5 * (anterior - seguinte)) / divisor),
      );
  }
  const atrasoInteiro = Math.round(atraso);
  if (Math.abs(atraso - atrasoInteiro) < 0.01) atraso = atrasoInteiro;
  const media = (soma - Math.abs(pico)) / Math.max(1, limite - 1);
  const confianca = media > 0 ? pico / media : 0;

  // With the right delay, the gain comes out in least squares in time.
  let produto = 0;
  let energia = 0;
  for (let i = Math.ceil(atraso); i < n; i += 1) {
    const indiceRef = i - atraso;
    const base = Math.floor(indiceRef);
    const fracao = indiceRef - base;
    const r =
      referencia[base]! * (1 - fracao) + referencia[base + 1]! * fracao;
    produto += capturado[i]! * r;
    energia += r * r;
  }
  return { atraso, ganho: energia > 0 ? produto / energia : 0, confianca };
}
