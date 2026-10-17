// Onde está o eco: quanto tempo o som que o app toca leva para voltar na
// captura do sistema, e com que ganho.
//
// Roda no thread principal, a pedido do worklet do mix-minus: a busca precisa
// de FFTs de dezenas de milhares de pontos, e a thread de áudio não pode parar
// para isso.
//
// GCC-PHAT, e não correlação simples: a captura é dominada pelo som dos outros
// programas, quase sempre grave e tonal, e na correlação simples um tom casa
// com qualquer atraso. Branquear o espectro dá o mesmo peso a cada frequência,
// e o eco — cópia fiel da referência em todas elas — aparece como um pico só.

/** FFT complexa radix-2, no lugar. `re.length` precisa ser potência de 2. */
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
  /** Em amostras: a captura repete a referência este tanto depois. */
  atraso: number;
  ganho: number;
  /** Altura do pico sobre o resto da correlação. Acima de ~6 é eco de verdade. */
  confianca: number;
}

/**
 * `capturado` e `referencia` são os mesmos instantes, lado a lado, com
 * comprimento potência de 2. Devolve null se a referência estiver em silêncio
 * — sem som nosso não há eco para achar.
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

  // C · conj(R), branqueado. PHAT completo (expoente 1) dá peso igual também
  // às frequências em que a referência quase não tem som, e ali só há ruído;
  // 0,7 é o meio-termo de costume.
  for (let k = 0; k < n; k += 1) {
    const re = cRe[k]! * rRe[k]! + cIm[k]! * rIm[k]!;
    const im = cIm[k]! * rRe[k]! - cRe[k]! * rIm[k]!;
    const peso = 1 / ((re * re + im * im) ** 0.35 + 1e-12);
    cRe[k] = re * peso;
    cIm[k] = im * peso;
  }
  fft(cRe, cIm, true);

  // A correlação é circular: atrasos acima de n/2 seriam negativos.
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

  // Com o atraso certo, o ganho sai por mínimos quadrados no tempo.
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
