// Where is the echo: how long does the sound the app plays take to return to the
// system capture, and with what gain.
//
// Runs on the main thread, at the request of the mix-minus worklet: the search needs
// FFTs of tens of thousands of points, and the audio thread cannot stop
// for that.
//
// GCC-PHAT, not simple correlation: capture is dominated by the sound of others
// programs, almost always low and tonal, and in simple correlation a home tone
// with any delay. Whitening the spectrum gives the same weight to each frequency,
// and the echo — a faithful copy of the reference in all of them — appears as a single peak.

/**
 * FFT radix-2 complex, in place. `re.length` must be power of 2.
 */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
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
  for (let size = 2; size <= n; size <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / size;
    const stepRe = Math.cos(angle);
    const stepIm = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < size / 2; k += 1) {
        const a = start + k;
        const b = a + size / 2;
        const tRe = re[b]! * wRe - im[b]! * wIm;
        const tIm = re[b]! * wIm + im[b]! * wRe;
        re[b] = re[a]! - tRe;
        im[b] = im[a]! - tIm;
        re[a]! += tRe;
        im[a]! += tIm;
        const nextRe = wRe * stepRe - wIm * stepIm;
        wIm = wRe * stepIm + wIm * stepRe;
        wRe = nextRe;
      }
    }
  }
  if (inverse)
    for (let i = 0; i < n; i += 1) {
      re[i]! /= n;
      im[i]! /= n;
    }
}

export interface EchoPath {
  /**
   * In samples: capture repeats the reference this much later.
   */
  delay: number;
  gain: number;
  /**
   * Peak height over the rest of the correlation. Above ~6 is a real echo.
   */
  confidence: number;
}

/**
 * `captured` and `reference` are the same instants, side by side, with
 * length power of 2. Returns null if the reference is silent
 * — without our sound there is no echo to find.
 */
export function estimateEchoPath(
  captured: Float32Array,
  reference: Float32Array,
  sampleRate: number,
  maxDelay_s = 0.5,
): EchoPath | null {
  const n = captured.length;
  let referenceEnergy = 0;
  for (const v of reference) referenceEnergy += v * v;
  if (referenceEnergy / n < 1e-7) return null;

  const cRe = Float64Array.from(captured);
  const cIm = new Float64Array(n);
  const rRe = Float64Array.from(reference);
  const rIm = new Float64Array(n);
  fft(cRe, cIm);
  fft(rRe, rIm);

  // C · conj(R), whitened. Full PHAT (exponent 1) gives equal weight too
  // to frequencies where the reference has almost no sound, and there is only noise;
  // 0.7 is the usual compromise.
  for (let k = 0; k < n; k += 1) {
    const re = cRe[k]! * rRe[k]! + cIm[k]! * rIm[k]!;
    const im = cIm[k]! * rRe[k]! - cRe[k]! * rIm[k]!;
    const weight = 1 / ((re * re + im * im) ** 0.35 + 1e-12);
    cRe[k] = re * weight;
    cIm[k] = im * weight;
  }
  fft(cRe, cIm, true);

  // The correlation is circular: delays above n/2 would be negative.
  const limit = Math.min(Math.round(maxDelay_s * sampleRate), n / 2);
  let delay = 0;
  let peak = -Infinity;
  let sum = 0;
  for (let d = 0; d < limit; d += 1) {
    const value = cRe[d]!;
    sum += Math.abs(value);
    if (value > peak) {
      peak = value;
      delay = d;
    }
  }
  // GCC-PHAT has equally high peaks every cycle for a tonal reference. Refine
  // locally against the original samples so a peak one phase alias away does
  // not make the subtraction amplify the tone instead of cancelling it.
  const refineWindow = Math.round(0.0015 * sampleRate);
  const refineStart = Math.max(0, delay - refineWindow);
  const refineEnd = Math.min(limit - 1, delay + refineWindow);
  const firstRefineSample = refineEnd;
  const correlationAt = (d: number) => {
    let localProduct = 0;
    let capturedEnergy = 0;
    let referencePower = 0;
    for (let i = firstRefineSample; i < n; i += 2) {
      const capturedLocal = captured[i]!;
      const referenceLocal = reference[i - d]!;
      localProduct += capturedLocal * referenceLocal;
      capturedEnergy += capturedLocal * capturedLocal;
      referencePower += referenceLocal * referenceLocal;
    }
    return (
      localProduct /
      Math.sqrt(Math.max(capturedEnergy * referencePower, 1e-30))
    );
  };
  let bestCorrelation = -Infinity;
  for (let d = refineStart; d <= refineEnd; d += 1) {
    const correlation = correlationAt(d);
    if (correlation > bestCorrelation) {
      bestCorrelation = correlation;
      delay = d;
    }
  }
  if (delay > 0 && delay < limit - 1) {
    const previous = correlationAt(delay - 1);
    const next = correlationAt(delay + 1);
    const divisor = previous - 2 * bestCorrelation + next;
    if (Math.abs(divisor) > 1e-12)
      delay += Math.max(
        -0.5,
        Math.min(0.5, (0.5 * (previous - next)) / divisor),
      );
  }
  const roundedDelay = Math.round(delay);
  if (Math.abs(delay - roundedDelay) < 0.01) delay = roundedDelay;
  const mean = (sum - Math.abs(peak)) / Math.max(1, limit - 1);
  const confidence = mean > 0 ? peak / mean : 0;

  // With the right delay, the gain comes out in least squares in time.
  let product = 0;
  let energy = 0;
  for (let i = Math.ceil(delay); i < n; i += 1) {
    const refIndex = i - delay;
    const base = Math.floor(refIndex);
    const fraction = refIndex - base;
    const r = reference[base]! * (1 - fraction) + reference[base + 1]! * fraction;
    product += captured[i]! * r;
    energy += r * r;
  }
  return { delay, gain: energy > 0 ? product / energy : 0, confidence };
}
