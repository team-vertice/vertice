// Plays each notification and measures the app output: "no error" alone proves nothing.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "test");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  // Entering a room already plays the automatic "joined" notice. Let it
  // finish before attaching the meter and measuring the explicit notices.
  await wait(2500);

  const ctx = playback.context;
  await ctx.resume();
  for (let i = 0; i < 100 && ctx.state !== "running"; i++) {
    await ctx.resume().catch(() => {});
    await wait(50);
  }
  const medidor = ctx.createAnalyser();
  medidor.fftSize = 2048;
  playback.master.connect(medidor);
  const buffer = new Float32Array(medidor.fftSize);
  const peak = async (ms) => {
    let p = 0;
    const endTime = Date.now() + ms;
    while (Date.now() < endTime) {
      await wait(30);
      medidor.getFloatTimeDomainData(buffer);
      for (const v of buffer) p = Math.max(p, Math.abs(v));
    }
    return Number(p.toFixed(4));
  };

  const result = { baselineSilence: await peak(400), notices: {} };
  for (const event of ["joined", "left", "microphone", "deafened", "screen"]) {
    // Wait for fetch/decodeAudioData and source.start(); otherwise the peak
    // window can end before the first (larger WAV) notice actually plays.
    await avisos.tocar(event);
    result.notices[event] = await peak(1200);
    await wait(400);
  }
  result.decodificados = [...avisos.decodificados().entries()].map(
    ([name, b]) => `${name}:${b ? Math.round(b.duration * 1000) + "ms" : "falhou"}`,
  );

  // Going deaf mutes the voices (their bus), not the app: the deafness
  // notification itself plays, as confirmation. Room notifications (someone entered)
  // are muted in the runtime, which is what decides what plays while deaf.
  await wait(300);
  await acoes.toggleDeafened();
  result.confirmacaoDaSurdez = await peak(1200);
  result.voicesWhenDeafened = playback.vozes?.gain.value ?? null;
  result.masterComSurdez = playback.master?.gain.value ?? null;
  await acoes.toggleDeafened();
  await wait(1500);

  // Turned off in the settings, it does not play either.
  avisos.definirAtivos(false);
  avisos.tocar("joined");
  result.desligado = await peak(1200);
  return result;
})();
