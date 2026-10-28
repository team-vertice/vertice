// Host: shares screen + PC sound and measures whether the other participant's VOICE
// is coming back inside what it transmits.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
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
  r.modoExclusivo = share.audioExcludesSelf;

  if (!(await esperar(() => state.peers.size > 0, 160))) return { ...r, erro: "ninguém conectou" };
  // waits for the synthetic voice on the other side to start
  await wait(12000);

  // Without exclusion at the source, mix-minus + gate provide the protection. Measuring before
  // the estimator converges measures its transient, not what the person hears.
  if (!r.modoExclusivo) {
    for (let i = 0; i < 80; i += 1) {
      const relatorio = mixMinus.relatorio;
      if (relatorio?.confiavel && relatorio.reducao_dB >= 10) break;
      await wait(250);
    }
  }

  const analise = playback.context;
  if (!analise || !playback.master)
    return { ...r, erro: "sem contexto de reprodução para medir a voz" };
  const an = analise.createAnalyser();
  an.fftSize = 8192;
  const fonteCapturada = analise.createMediaStreamSource(
    state.systemAudioStream,
  );
  fonteCapturada.connect(an);
  const referencia = analise.createAnalyser();
  referencia.fftSize = 8192;
  playback.master.connect(referencia);
  const espectro = new Float32Array(an.frequencyBinCount);
  const espectroReferencia = new Float32Array(referencia.frequencyBinCount);
  const porBin = analise.sampleRate / an.fftSize;
  const level = (hz) => {
    const c = Math.round(hz / porBin);
    let m = -Infinity;
    for (let i = c - 2; i <= c + 2; i += 1) m = Math.max(m, espectro[i]);
    return m;
  };
  const nivelReferencia = (hz) => {
    const c = Math.round(hz / porBin);
    let m = -Infinity;
    for (let i = c - 2; i <= c + 2; i += 1)
      m = Math.max(m, espectroReferencia[i]);
    return m;
  };
  let vozDoOutro = -Infinity;
  let vozNaSaida = -Infinity;
  let outroApp = -Infinity;
  for (let i = 0; i < 40; i += 1) {
    await wait(80);
    an.getFloatFrequencyData(espectro);
    referencia.getFloatFrequencyData(espectroReferencia);
    vozDoOutro = Math.max(vozDoOutro, level(660));
    vozNaSaida = Math.max(vozNaSaida, nivelReferencia(660));
    outroApp = Math.max(outroApp, level(440));
  }
  r.vozDoOutro_dB = Number(vozDoOutro.toFixed(1));
  r.vozNaSaida_dB = Number(vozNaSaida.toFixed(1));
  r.outroApp_dB = Number(outroApp.toFixed(1));
  r.estaDevolvendoAVoz = vozDoOutro > -70;
  r.ganhoDoPortao = duck.gain ? Number(duck.gain.gain.value.toFixed(3)) : null;
  // What the protection itself measured: that is what says whether mix-minus converged.
  r.relatorio = mixMinus.relatorio;
  r.contexto = playback.context?.state ?? null;
  fonteCapturada.disconnect(an);
  playback.master.disconnect(referencia);
  an.disconnect();
  referencia.disconnect();
  return r;
})();
