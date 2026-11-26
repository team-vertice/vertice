// Diagnostic: how long the sound the app plays takes to come back in the
// system capture, and with what gain. That is what mix-minus must estimate on its own.
//
// Plays noise bursts through the master (the same path as voices), records the
// reference and the raw capture side by side in the SAME graph and correlates them.
// Noise, not a tone: a tone matches equally well at every period and the
// correlation does not say which delay it is.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await waitFor(() => state.room);
  ui.clicar("botao-tela");
  await waitFor(() => document.querySelector(".share-source"), 120);
  document.querySelector(".share-source")?.click();
  await wait(300);
  ui.marcar("com-audio", true);
  ui.clicar("confirmar-compartilhamento");
  if (!(await waitFor(() => state.screenSharing, 140))) return { erro: "did not share" };
  if (!state.systemAudioRaw) return { erro: "no raw capture (exclusive mode?)" };

  const ctx = playback.context;
  const taxa = ctx.sampleRate;
  const segundos = 6;
  const code = `
    class Gravador extends AudioWorkletProcessor {
      constructor({ processorOptions }) {
        super();
        this.total = processorOptions.total;
        this.ref = new Float32Array(this.total);
        this.cap = new Float32Array(this.total);
        this.n = 0;
      }
      process(entradas) {
        const ref = entradas[0]?.[0];
        const cap = entradas[1]?.[0];
        const quadros = (ref || cap)?.length || 128;
        for (let i = 0; i < quadros && this.n < this.total; i += 1, this.n += 1) {
          this.ref[this.n] = ref ? ref[i] : 0;
          this.cap[this.n] = cap ? cap[i] : 0;
        }
        if (this.n >= this.total) {
          this.port.postMessage({ ref: this.ref, cap: this.cap });
          return false;
        }
        return true;
      }
    }
    registerProcessor("gravador", Gravador);`;
  await ctx.audioWorklet.addModule(
    URL.createObjectURL(new Blob([code], { type: "text/javascript" })),
  );
  const gravador = new AudioWorkletNode(ctx, "gravador", {
    numberOfInputs: 2,
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: "explicit",
    processorOptions: { total: taxa * segundos },
  });
  playback.master.connect(gravador, 0, 0);
  ctx.createMediaStreamSource(state.systemAudioRaw).connect(gravador, 0, 1);

  // Bursts of 150 ms every second, white noise at -14 dBFS.
  const ruido = ctx.createBuffer(1, taxa * segundos, taxa);
  const data = ruido.getChannelData(0);
  for (let i = 0; i < data.length; i += 1)
    data[i] = i % taxa < taxa * 0.15 ? (Math.random() * 2 - 1) * 0.2 : 0;
  const source = ctx.createBufferSource();
  source.buffer = ruido;
  source.connect(playback.master);
  const gravado = new Promise((r) => (gravador.port.onmessage = ({ data }) => r(data)));
  source.start();
  const { ref, cap } = await gravado;

  // Normalized cross-correlation for delays from 0 to 1.5 s, decimated by 4
  // in the coarse search and refined sample by sample around the peak.
  const correlacao = (delay) => {
    let produto = 0, energiaRef = 0, energiaCap = 0;
    for (let n = delay; n < ref.length; n += 1) {
      const r = ref[n - delay];
      const c = cap[n];
      produto += r * c;
      energiaRef += r * r;
      energiaCap += c * c;
    }
    return {
      rho: produto / Math.sqrt(energiaRef * energiaCap || 1),
      ganho: produto / (energiaRef || 1),
    };
  };
  let melhor = { atraso: 0, rho: -1, ganho: 0 };
  for (let delay = 0; delay < taxa * 1.5; delay += 4) {
    const c = correlacao(delay);
    if (c.rho > melhor.rho) melhor = { atraso: delay, ...c };
  }
  for (let delay = Math.max(0, melhor.atraso - 4); delay <= melhor.atraso + 4; delay += 1) {
    const c = correlacao(delay);
    if (c.rho > melhor.rho) melhor = { atraso: delay, ...c };
  }
  // How much subtracting with this delay and this gain removes from the capture.
  let before = 0, after = 0;
  for (let n = melhor.atraso; n < cap.length; n += 1) {
    const e = cap[n] - melhor.ganho * ref[n - melhor.atraso];
    before += cap[n] * cap[n];
    after += e * e;
  }
  return {
    taxa,
    atraso_ms: Number(((melhor.atraso / taxa) * 1000).toFixed(1)),
    correlacao: Number(melhor.rho.toFixed(3)),
    ganho: Number(melhor.ganho.toFixed(3)),
    reducaoPossivel_dB: Number((10 * Math.log10(before / (after || 1e-12))).toFixed(1)),
    relatorioDoCancelador: mixMinus.relatorio,
  };
})();
