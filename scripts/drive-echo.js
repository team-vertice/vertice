// Checks two defenses against echo:
// A) the PC sound capture does not include the app's own audio;
// B) automatic attenuation lowers the sharing when someone speaks.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const resultado = {};

  ui.definir("entrada-nome", "teste");
  ui.clicar("botao-visitante");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("sala-PATIO"); i += 1)
    await wait(250);
  ui.clicar("sala-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);

  // The app plays 880 Hz through the SAME path as remote voices (the
  // playback graph). Playing outside it would not help: it is through this path that the app
  // knows it is emitting sound.
  const contexto = playback.context;
  await contexto.resume();
  const voice = contexto.createOscillator();
  const volume = contexto.createGain();
  voice.frequency.value = 880;
  volume.gain.value = 0.3;
  voice.connect(volume).connect(playback.master);
  voice.start();
  await wait(1500);

  ui.clicar("botao-tela");
  // Waits for the thumbnails to arrive instead of betting on a fixed time.
  for (let i = 0; i < 60 && !document.querySelector(".share-source"); i += 1)
    await wait(250);
  const fonte = document.querySelector(".share-source");
  if (!fonte) return { erro: "seletor não listou fontes" };
  fonte.click();
  await wait(300);
  ui.marcar("com-audio", true);
  ui.clicar("confirmar-compartilhamento");
  for (let i = 0; i < 60 && !state.screenSharing; i += 1) await wait(250);
  await wait(500);

  if (!state.systemAudioStream?.getAudioTracks().length) {
    voice.stop();
    return { erro: "não capturou áudio do sistema" };
  }

  resultado.modoExclusivo = share.audioExcludesSelf;

  // Measures what is REALLY going out to others (already with the gate, when
  // it exists), in two situations: with the app playing and in silence.
  const criarMedidor = (fluxo, contextoCompartilhado = null) => {
    if (!fluxo) return null;
    const analise = contextoCompartilhado || new AudioContext();
    const analisador = analise.createAnalyser();
    analisador.fftSize = 8192;
    if (contextoCompartilhado) fluxo.connect(analisador);
    else analise.createMediaStreamSource(fluxo).connect(analisador);
    const espectro = new Float32Array(analisador.frequencyBinCount);
    const porBin = analise.sampleRate / analisador.fftSize;
    const level = (hz) => {
      const centro = Math.round(hz / porBin);
      let maior = -Infinity;
      for (let i = centro - 2; i <= centro + 2; i += 1)
        maior = Math.max(maior, espectro[i]);
      return maior;
    };
    return {
      medir: async (voltas) => {
        let outro = -Infinity;
        let proprio = -Infinity;
        for (let i = 0; i < voltas; i += 1) {
          await wait(80);
          analisador.getFloatFrequencyData(espectro);
          outro = Math.max(outro, level(440));
          proprio = Math.max(proprio, level(880));
        }
        return {
          outro: Number(outro.toFixed(1)),
          proprio: Number(proprio.toFixed(1)),
        };
      },
      fechar: () => {
        if (contextoCompartilhado) fluxo.disconnect(analisador);
        else return analise.close();
      },
    };
  };
  const medidor = criarMedidor(state.systemAudioStream);
  const bruto = criarMedidor(state.systemAudioRaw);
  const referencia = criarMedidor(playback.master, contexto);
  if (!medidor) return { erro: "sem medidor de áudio transmitido" };

  // Gives the protection time to settle. Waiting for the GATE would be too early:
  // it closes almost immediately, and the canceller is still gathering estimates —
  // measuring here would measure the gate instead of mix-minus, which is what this mode tests.
  for (let i = 0; i < 60; i += 1) {
    if (share.audioExcludesSelf || mixMinus.relatorio?.confiavel) break;
    await wait(250);
  }
  resultado.comOAppTocando = await medidor.medir(25);
  resultado.brutoComOAppTocando = bruto ? await bruto.medir(25) : null;
  resultado.referenciaComOAppTocando = referencia
    ? await referencia.medir(25)
    : null;
  resultado.ganhoComOAppTocando = Number((duck.gain?.gain.value ?? 1).toFixed(3));
  // Read with the sound still playing: stopped, the reference disappears and the gain drops to zero.
  resultado.relatorio = mixMinus.relatorio || null;
  resultado.mixMinusConfiavel = Boolean(mixMinus.relatorio?.confiavel);
  voice.stop();
  voice.disconnect();
  volume.disconnect();
  await wait(2000);
  resultado.comOAppEmSilencio = await medidor.medir(25);
  resultado.ganhoEmSilencio = Number((duck.gain?.gain.value ?? 1).toFixed(3));
  resultado.portaoAbertoComOAppTocando = resultado.ganhoComOAppTocando > 0.8;
  resultado.cancelamentoEficaz = Boolean(
    resultado.relatorio?.confiavel && resultado.relatorio.reducao_dB >= 10,
  );
  const chamadaDb = Number(resultado.comOAppTocando.proprio ?? -Infinity);
  const outroAppDb = Number(resultado.comOAppTocando.outro ?? -Infinity);
  // Residual noise is evaluated by the volume and by the difference from the
  // shared audio, as in the return test between two participants.
  resultado.protegido = resultado.modoExclusivo
    ? chamadaDb < -40 && outroAppDb - chamadaDb > 15
    : chamadaDb < -40 &&
      outroAppDb - chamadaDb > 15 &&
      (resultado.cancelamentoEficaz || resultado.ganhoComOAppTocando < 0.05);
  await Promise.all([medidor.fechar(), bruto?.fechar(), referencia?.fechar()]);

  return resultado;
})();
