// Host: shares screen + PC sound and goes deaf, which is the scenario where
// the stream sound started to stutter after about 30 s.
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

  // Peak of what goes out to others: separates "the tone was not captured" from
  // "deafness cut the stream".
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

  // Continuous measurement after going deaf, reported through the console (the page
  // stays alive after the RESULT). The measurement context has its own inaudible
  // floor: without it, it could itself fall into the fake output and ruin the
  // ruler.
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
          // How far the playback graph advanced per second of wall
          // clock: 1 on the real output; the fake output loses cycles.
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
    // Without exclusion at the source, the screen sound goes through the playback graph —
    // the path where the defect happens.
    modoExclusivo: share.audioExcludesSelf,
  };
})();
