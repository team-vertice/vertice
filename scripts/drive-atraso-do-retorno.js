// Diagnóstico: quanto tempo o som que o app toca leva para voltar na captura
// do sistema, e com que ganho. É o que o mix-minus precisa estimar sozinho.
//
// Toca rajadas de ruído pelo master (o mesmo caminho das vozes), grava a
// referência e a captura bruta lado a lado no MESMO grafo e correlaciona.
// Ruído, e não um tom: um tom casa igualmente bem a cada período e a
// correlação não diz qual é o atraso.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  ui.clicar("botao-tela");
  await esperar(() => document.querySelector(".share-source"), 120);
  document.querySelector(".share-source")?.click();
  await wait(300);
  ui.marcar("com-audio", true);
  ui.clicar("confirmar-compartilhamento");
  if (!(await esperar(() => state.screenSharing, 140))) return { erro: "não compartilhou" };
  if (!state.systemAudioRaw) return { erro: "sem captura bruta (modo exclusivo?)" };

  const ctx = playback.context;
  const taxa = ctx.sampleRate;
  const segundos = 6;
  const codigo = `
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
    URL.createObjectURL(new Blob([codigo], { type: "text/javascript" })),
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

  // Rajadas de 150 ms a cada segundo, ruído branco a -14 dBFS.
  const ruido = ctx.createBuffer(1, taxa * segundos, taxa);
  const dados = ruido.getChannelData(0);
  for (let i = 0; i < dados.length; i += 1)
    dados[i] = i % taxa < taxa * 0.15 ? (Math.random() * 2 - 1) * 0.2 : 0;
  const fonte = ctx.createBufferSource();
  fonte.buffer = ruido;
  fonte.connect(playback.master);
  const gravado = new Promise((r) => (gravador.port.onmessage = ({ data }) => r(data)));
  fonte.start();
  const { ref, cap } = await gravado;

  // Correlação cruzada normalizada para atrasos de 0 a 1,5 s, decimada por 4
  // na busca grossa e refinada amostra a amostra em volta do pico.
  const correlacao = (atraso) => {
    let produto = 0, energiaRef = 0, energiaCap = 0;
    for (let n = atraso; n < ref.length; n += 1) {
      const r = ref[n - atraso];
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
  for (let atraso = 0; atraso < taxa * 1.5; atraso += 4) {
    const c = correlacao(atraso);
    if (c.rho > melhor.rho) melhor = { atraso, ...c };
  }
  for (let atraso = Math.max(0, melhor.atraso - 4); atraso <= melhor.atraso + 4; atraso += 1) {
    const c = correlacao(atraso);
    if (c.rho > melhor.rho) melhor = { atraso, ...c };
  }
  // Quanto subtrair com esse atraso e esse ganho tira da captura.
  let antes = 0, depois = 0;
  for (let n = melhor.atraso; n < cap.length; n += 1) {
    const e = cap[n] - melhor.ganho * ref[n - melhor.atraso];
    antes += cap[n] * cap[n];
    depois += e * e;
  }
  return {
    taxa,
    atraso_ms: Number(((melhor.atraso / taxa) * 1000).toFixed(1)),
    correlacao: Number(melhor.rho.toFixed(3)),
    ganho: Number(melhor.ganho.toFixed(3)),
    reducaoPossivel_dB: Number((10 * Math.log10(antes / (depois || 1e-12))).toFixed(1)),
    relatorioDoCancelador: mixMinus.relatorio,
  };
})();
