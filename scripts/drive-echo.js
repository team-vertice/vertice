// Verifica duas defesas contra eco:
// A) a captura do som do PC não inclui o áudio do próprio Vértice;
// B) a atenuação automática abaixa o compartilhamento quando alguém fala.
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

  // O app toca 880 Hz pelo MESMO caminho das vozes remotas (o grafo de
  // reprodução). Tocar por fora não serviria: é por esse caminho que o app
  // sabe que está emitindo som.
  const contexto = playback.context;
  await contexto.resume();
  const voz = contexto.createOscillator();
  const volume = contexto.createGain();
  voz.frequency.value = 880;
  volume.gain.value = 0.3;
  voz.connect(volume).connect(playback.master);
  voz.start();
  await wait(1500);

  ui.clicar("botao-tela");
  // Espera as miniaturas chegarem em vez de apostar num tempo fixo.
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
    voz.stop();
    return { erro: "não capturou áudio do sistema" };
  }

  resultado.modoExclusivo = share.audioExcludesSelf;

  // Mede o que está REALMENTE saindo para os outros (já com o portão, quando
  // ele existe), em duas situações: com o app tocando e em silêncio.
  const criarMedidor = (fluxo, contextoCompartilhado = null) => {
    if (!fluxo) return null;
    const analise = contextoCompartilhado || new AudioContext();
    const analisador = analise.createAnalyser();
    analisador.fftSize = 8192;
    if (contextoCompartilhado) fluxo.connect(analisador);
    else analise.createMediaStreamSource(fluxo).connect(analisador);
    const espectro = new Float32Array(analisador.frequencyBinCount);
    const porBin = analise.sampleRate / analisador.fftSize;
    const nivel = (hz) => {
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
          outro = Math.max(outro, nivel(440));
          proprio = Math.max(proprio, nivel(880));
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

  // Dá tempo de a proteção entrar em regime. Esperar o PORTÃO seria cedo demais:
  // ele fecha quase na hora, e o cancelador ainda está juntando estimativas —
  // sair aqui mediria o portão em vez do mix-minus, que é o que este modo testa.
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
  // Lido com o som ainda tocando: parado, a referência some e o ganho zera.
  resultado.relatorio = mixMinus.relatorio || null;
  resultado.mixMinusConfiavel = Boolean(mixMinus.relatorio?.confiavel);
  voz.stop();
  voz.disconnect();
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
  // Ruído residual é avaliado pelo volume e pela diferença para o áudio
  // compartilhado, como no teste de retorno entre dois participantes.
  resultado.protegido = resultado.modoExclusivo
    ? chamadaDb < -40 && outroAppDb - chamadaDb > 15
    : chamadaDb < -40 &&
      outroAppDb - chamadaDb > 15 &&
      (resultado.cancelamentoEficaz || resultado.ganhoComOAppTocando < 0.05);
  await Promise.all([medidor.fechar(), bruto?.fechar(), referencia?.fechar()]);

  return resultado;
})();
