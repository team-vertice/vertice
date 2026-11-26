// Measures the QUALITY of the voice arriving over WebRTC: a pure 660 Hz tone has to
// arrive pure. Distortion ("robotic") spreads energy through the harmonics and the
// rest of the spectrum; dropouts show up as windows with no sound.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "host");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  if (!(await waitFor(() => state.peers.size > 0))) return { error: "nobody connected" };
  const peer = [...state.peers.values()][0];
  if (!(await waitFor(() => playback.saidas.get(`${peer.id}:voice`)?.gain, 160)))
    return { error: "voice channel did not appear" };

  const ctx = playback.context;
  const gain = playback.saidas.get(`${peer.id}:voice`).gain;
  const an = ctx.createAnalyser();
  an.fftSize = 8192;
  an.smoothingTimeConstant = 0;
  gain.connect(an);
  const espectro = new Float32Array(an.frequencyBinCount);
  const wave = new Float32Array(an.fftSize);
  const porBin = ctx.sampleRate / an.fftSize;
  const binDe = (hz) => Math.round(hz / porBin);
  const lin = (dB) => 10 ** (dB / 20);

  // Timeline coordinated with the speaker: it changes the sensitivity around
  // 2 s and doubles the gain at 30 s, counted from the start of the tone.
  await wait(5000);
  const windows = [];
  let fundamental = -Infinity, harmonics = -Infinity, noise = -Infinity;
  for (let i = 0; i < 120; i += 1) {
    await wait(50);
    an.getFloatFrequencyData(espectro);
    an.getFloatTimeDomainData(wave);
    let peak = 0;
    for (const v of wave) peak = Math.max(peak, Math.abs(v));
    windows.push(Number(peak.toFixed(4)));

    const c = binDe(660);
    let f = -Infinity;
    for (let k = c - 2; k <= c + 2; k += 1) f = Math.max(f, espectro[k]);
    fundamental = Math.max(fundamental, f);
    for (const h of [1320, 1980, 2640]) {
      const b = binDe(h);
      for (let k = b - 2; k <= b + 2; k += 1)
        harmonics = Math.max(harmonics, espectro[k]);
    }
    // Energy away from the tone: that is where the "robotic" sound shows up.
    let somaRuido = 0, n = 0;
    for (let k = binDe(300); k < binDe(5000); k += 1) {
      if (Math.abs(k - c) <= 4) continue;
      if ([1320, 1980, 2640].some((h) => Math.abs(k - binDe(h)) <= 4)) continue;
      somaRuido += lin(espectro[k]) ** 2;
      n += 1;
    }
    noise = Math.max(noise, 20 * Math.log10(Math.sqrt(somaRuido / n)));
  }

  const activeWindows = windows.filter((p) => p > 0.02);

  const peakEvery = async (segundos) => {
    let maior = 0;
    const endTime = Date.now() + segundos * 1000;
    while (Date.now() < endTime) {
      await wait(60);
      an.getFloatTimeDomainData(wave);
      for (const v of wave) maior = Math.max(maior, Math.abs(v));
    }
    return Number(maior.toFixed(4));
  };

  // The speaker adjusts the processing controls around here and, at the end,
  // doubles the microphone gain. The two windows compare before and after.
  const peakWithNormalGain = await peakEvery(6);
  await wait(20000); // the gain doubles around here
  const peakWithDoubleGain = await peakEvery(8);

  return {
    peakWithNormalGain,
    peakWithDoubleGain,
    gainRatio: Number((peakWithDoubleGain / (peakWithNormalGain || 1)).toFixed(2)),
    fundamental_dB: Number(fundamental.toFixed(1)),
    harmonicsDb: Number(harmonics.toFixed(1)),
    backgroundNoiseDb: Number(noise.toFixed(1)),
    purityDb: Number((fundamental - harmonics).toFixed(1)),
    signalToNoiseDb: Number((fundamental - noise).toFixed(1)),
    windowsWithSound: activeWindows.length,
    totalWindows: windows.length,
    averagePeak: Number((activeWindows.reduce((a, b) => a + b, 0) / (activeWindows.length || 1)).toFixed(4)),
    minimumPeak: Number(Math.min(...(activeWindows.length ? activeWindows : [0])).toFixed(4)),
    contextRate: ctx.sampleRate,
  };
})();
