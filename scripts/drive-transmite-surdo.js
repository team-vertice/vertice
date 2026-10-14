// Anfitrião: compartilha tela + som do PC e fica surdo, que é o cenário em que
// o som da transmissão passava a picotar depois de uns 30 s.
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

  // Pico do que sai para os outros: separa "o tom não foi capturado" de "a
  // surdez cortou a transmissão".
  const medir = async () => {
    const analise = new AudioContext();
    const an = analise.createAnalyser();
    analise.createMediaStreamSource(state.systemAudioStream).connect(an);
    const onda = new Float32Array(an.fftSize);
    let pico = 0;
    for (let i = 0; i < 20; i += 1) {
      await wait(50);
      an.getFloatTimeDomainData(onda);
      for (const v of onda) pico = Math.max(pico, Math.abs(v));
    }
    await analise.close();
    return Number(pico.toFixed(3));
  };
  await wait(1500);
  const picoAntes = await medir();
  ui.clicar("botao-surdez");
  await esperar(() => state.deafened);
  await wait(1500);

  // Medição contínua depois de ficar surdo, relatada pelo console (a página
  // segue viva depois do RESULTADO). O contexto de medição tem o próprio piso
  // inaudível: sem ele, ele mesmo poderia cair na saída falsa e estragar a
  // régua.
  const analise = new AudioContext();
  const piso = analise.createConstantSource();
  piso.offset.value = 1e-9;
  piso.connect(analise.destination);
  piso.start();
  const bruto = await instalarDetector(
    analise,
    analise.createMediaStreamSource(state.systemAudioRaw),
  );
  const enviado = await instalarDetector(
    analise,
    analise.createMediaStreamSource(state.systemAudioStream),
  );
  const grafo = playback.context;
  let relogio = { parede: performance.now(), audio: grafo.currentTime };
  const inicio = performance.now();
  setInterval(async () => {
    const agora = { parede: performance.now(), audio: grafo.currentTime };
    console.warn(
      "ESTALOS " +
        JSON.stringify({
          aos_s: Math.round((agora.parede - inicio) / 1000),
          // Quanto o grafo de reprodução andou por segundo de relógio de
          // parede: 1 na saída real; a saída falsa perde ciclos.
          ritmoDoGrafo: Number(
            ((agora.audio - relogio.audio) / ((agora.parede - relogio.parede) / 1000)).toFixed(3),
          ),
          bruto: await bruto.colher(),
          enviado: await enviado.colher(),
        }),
    );
    relogio = agora;
  }, 5000);

  return {
    picoAntes,
    picoSurdo: await medir(),
    ganhoDoPortao: duck.gain?.gain.value ?? null,
    compartilhando: state.screenSharing,
    surdo: state.deafened,
    temAudioDoSistema: Boolean(state.systemAudioStream?.getAudioTracks().length),
    // Sem exclusão na origem o som da tela passa pelo grafo de reprodução —
    // o caminho em que o defeito acontece.
    modoExclusivo: share.audioExcludesSelf,
  };
})();
