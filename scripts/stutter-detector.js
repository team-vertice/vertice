// Click detector for a pure tone, shared by the sound scripts.
//
// For a sine wave, each sample is predicted exactly by the previous two:
// x[n] = 2·cos(ω)·x[n-1] − x[n-2]. Codec and resampling leave a small,
// constant prediction error; a hole or jump in the stream becomes an error
// the size of the tone itself. Runs in an AudioWorklet, so it measures ALL
// samples, without depending on a page timer — which gets slow with the window hidden.
//
// The orchestrators read this file and paste it before the script: it defines
// `instalarDetector(contexto, no, hz)`, which returns `colher()` with the
// accumulated value since the last collection.
const CODIGO_DO_DETECTOR = `
class DetectorDeEstalo extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.k = 2 * Math.cos((2 * Math.PI * processorOptions.hz) / sampleRate);
    this.a = 0;
    this.b = 0;
    this.amplitude = 0;
    this.zerar();
    this.port.onmessage = () => {
      this.port.postMessage({
        segundos: this.amostras / sampleRate,
        clicks: this.clicks,
        worstError: this.worstError,
        amplitude: this.amplitude,
      });
      this.zerar();
    };
  }
  zerar() {
    this.amostras = 0;
    this.clicks = 0;
    this.worstError = 0;
  }
  process(entradas) {
    const x = entradas[0]?.[0];
    if (!x) return true;
    for (let i = 0; i < x.length; i += 1) {
      const v = x[i];
      // Amplitude with slow decay: tracks the tone without following the click.
      this.amplitude = Math.max(Math.abs(v), this.amplitude * 0.99995);
      const error = Math.abs(v - this.k * this.a + this.b);
      if (this.amplitude > 0.01) {
        const relativo = error / this.amplitude;
        if (relativo > this.worstError) this.worstError = relativo;
        if (relativo > 0.1) this.clicks += 1;
      }
      this.b = this.a;
      this.a = v;
    }
    this.amostras += x.length;
    return true;
  }
}
registerProcessor("stutter-detector", DetectorDeEstalo);
`;

async function instalarDetector(contexto, no, hz = 440) {
  if (!contexto.__detectorCarregado) {
    const url = URL.createObjectURL(
      new Blob([CODIGO_DO_DETECTOR], { type: "text/javascript" }),
    );
    await contexto.audioWorklet.addModule(url);
    contexto.__detectorCarregado = true;
  }
  const detector = new AudioWorkletNode(contexto, "stutter-detector", {
    numberOfOutputs: 0,
    processorOptions: { hz },
  });
  no.connect(detector);
  return {
    colher: () =>
      new Promise((resolve) => {
        detector.port.onmessage = ({ data }) =>
          resolve({
            segundos: Number(data.segundos.toFixed(2)),
            clicks: data.clicks,
            worstError: Number(data.worstError.toFixed(3)),
            amplitude: Number(data.amplitude.toFixed(3)),
          });
        detector.port.postMessage(null);
      }),
  };
}
