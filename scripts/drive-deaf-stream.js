// Host: shares screen + PC sound and goes deaf, which is the scenario where
// the stream sound started to stutter after about 30 s.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "host");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);

  ui.clicar("screen-button");
  await waitFor(() => document.querySelector(".share-source"), 120);
  document.querySelector(".share-source")?.click();
  await wait(300);
  ui.marcar("with-audio", true);
  ui.clicar("confirm-sharing");
  if (!(await waitFor(() => state.screenSharing, 140))) return { error: "did not share" };

  // Peak of what goes out to others: separates "the tone was not captured" from
  // "deafness cut the stream".
  const measure = async () => {
    const analise = new AudioContext();
    const an = analise.createAnalyser();
    analise.createMediaStreamSource(state.systemAudioStream).connect(an);
    const wave = new Float32Array(an.fftSize);
    let peak = 0;
    for (let i = 0; i < 20; i += 1) {
      await wait(50);
      an.getFloatTimeDomainData(wave);
      for (const v of wave) peak = Math.max(peak, Math.abs(v));
    }
    await analise.close();
    return Number(peak.toFixed(3));
  };
  await wait(1500);
  const picoAntes = await measure();
  ui.clicar("deafen-button");
  await waitFor(() => state.deafened);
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
  const raw = await instalarDetector(
    analise,
    analise.createMediaStreamSource(state.systemAudioRaw),
  );
  const sent = await instalarDetector(
    analise,
    analise.createMediaStreamSource(state.systemAudioStream),
  );
  const grafo = playback.context;
  let relogio = { parede: performance.now(), audio: grafo.currentTime };
  const start = performance.now();
  setInterval(async () => {
    const now = { parede: performance.now(), audio: grafo.currentTime };
    console.warn(
      "CLICKS " +
        JSON.stringify({
          atSeconds: Math.round((now.parede - start) / 1000),
          // How far the playback graph advanced per second of wall
          // clock: 1 on the real output; the fake output loses cycles.
          graphPace: Number(
            ((now.audio - relogio.audio) / ((now.parede - relogio.parede) / 1000)).toFixed(3),
          ),
          raw: await raw.colher(),
          sent: await sent.colher(),
        }),
    );
    relogio = now;
  }, 5000);

  return {
    picoAntes,
    picoSurdo: await measure(),
    gateGain: duck.gain?.gain.value ?? null,
    compartilhando: state.screenSharing,
    deafened: state.deafened,
    temAudioDoSistema: Boolean(state.systemAudioStream?.getAudioTracks().length),
    // Without exclusion at the source, the screen sound goes through the playback graph —
    // the path where the defect happens.
    exclusiveMode: share.audioExcludesSelf,
  };
})();
