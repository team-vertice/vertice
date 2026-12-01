// Host: shares screen + PC sound and measures whether the other participant's VOICE
// is coming back inside what it transmits.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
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
  r.exclusiveMode = share.audioExcludesSelf;

  if (!(await waitFor(() => state.peers.size > 0, 160))) return { ...r, error: "nobody connected" };
  // The voice channel is the proof that the other side is already producing audio; only
  // then does it make sense to wait for the measurement windows.
  const peer = [...state.peers.values()][0];
  if (
    !(await waitFor(
      () => playback.saidas.get(`${peer.id}:voice`)?.gain,
      160,
    ))
  )
    return { ...r, error: "voice channel did not appear" };
  // The channel exists as soon as the track is negotiated; the tone only arrives after the
  // speaker's microphone gate opens. Measuring in between would read silence.
  const voiceGain = playback.saidas.get(`${peer.id}:voice`).gain;
  const voiceAnalyser = playback.context.createAnalyser();
  voiceAnalyser.fftSize = 2048;
  voiceGain.connect(voiceAnalyser);
  const voiceSamples = new Float32Array(voiceAnalyser.fftSize);
  let heardVoice = false;
  for (let i = 0; i < 80; i += 1) {
    await wait(250);
    voiceAnalyser.getFloatTimeDomainData(voiceSamples);
    if (voiceSamples.some((value) => Math.abs(value) > 0.01)) {
      heardVoice = true;
      break;
    }
  }
  voiceGain.disconnect(voiceAnalyser);
  if (!heardVoice)
    return { ...r, error: "the other side's voice never arrived" };
  await wait(1000);

  // Without exclusion at the source, mix-minus + gate provide the protection. Measuring before
  // the estimator converges measures its transient, not what the person hears.
  if (!r.exclusiveMode) {
    for (let i = 0; i < 80; i += 1) {
      const report = mixMinus.relatorio;
      if (report?.reliable && report.reductionDb >= 10) break;
      await wait(250);
    }
  }

  const analise = playback.context;
  if (!analise || !playback.master)
    return { ...r, error: "no playback context to measure voice" };
  const an = analise.createAnalyser();
  an.fftSize = 8192;
  const capturedSource = analise.createMediaStreamSource(
    state.systemAudioStream,
  );
  capturedSource.connect(an);
  const reference = analise.createAnalyser();
  reference.fftSize = 8192;
  playback.master.connect(reference);
  const spectrum = new Float32Array(an.frequencyBinCount);
  const referenceSpectrum = new Float32Array(reference.frequencyBinCount);
  const perBin = analise.sampleRate / an.fftSize;
  const level = (hz) => {
    const c = Math.round(hz / perBin);
    let m = -Infinity;
    for (let i = c - 2; i <= c + 2; i += 1) m = Math.max(m, spectrum[i]);
    return m;
  };
  const referenceLevel = (hz) => {
    const c = Math.round(hz / perBin);
    let m = -Infinity;
    for (let i = c - 2; i <= c + 2; i += 1)
      m = Math.max(m, referenceSpectrum[i]);
    return m;
  };
  let otherVoice = -Infinity;
  let voiceInOutput = -Infinity;
  let otherApp = -Infinity;
  for (let i = 0; i < 40; i += 1) {
    await wait(80);
    an.getFloatFrequencyData(spectrum);
    reference.getFloatFrequencyData(referenceSpectrum);
    otherVoice = Math.max(otherVoice, level(660));
    voiceInOutput = Math.max(voiceInOutput, referenceLevel(660));
    otherApp = Math.max(otherApp, level(440));
  }
  r.otherVoiceDb = Number(otherVoice.toFixed(1));
  r.voiceInOutputDb = Number(voiceInOutput.toFixed(1));
  r.otherAppDb = Number(otherApp.toFixed(1));
  r.isReturningVoice = otherVoice > -70;
  r.gateGain = duck.gain ? Number(duck.gain.gain.value.toFixed(3)) : null;
  // What the protection itself measured: that is what says whether mix-minus converged.
  r.report = mixMinus.relatorio;
  r.context = playback.context?.state ?? null;
  capturedSource.disconnect(an);
  playback.master.disconnect(reference);
  an.disconnect();
  reference.disconnect();
  return r;
})();
