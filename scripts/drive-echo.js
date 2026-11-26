// Checks two defenses against echo:
// A) the PC sound capture does not include the app's own audio;
// B) automatic attenuation lowers the sharing when someone speaks.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const result = {};

  for (let u = 0; u < 80 && !ui.existe("name-input"); u += 1) await new Promise((r) => setTimeout(r, 250));
  ui.definir("name-input", "test");
  ui.clicar("guest-button");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("room-PATIO"); i += 1)
    await wait(250);
  ui.clicar("room-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);

  // The app plays 880 Hz through the SAME path as remote voices (the
  // playback graph). Playing outside it would not help: it is through this path that the app
  // knows it is emitting sound.
  const audioContext = playback.context;
  await audioContext.resume();
  const voice = audioContext.createOscillator();
  const volume = audioContext.createGain();
  voice.frequency.value = 880;
  volume.gain.value = 0.3;
  voice.connect(volume).connect(playback.master);
  voice.start();
  await wait(1500);

  ui.clicar("screen-button");
  // Waits for the thumbnails to arrive instead of betting on a fixed time.
  for (let i = 0; i < 60 && !document.querySelector(".share-source"); i += 1)
    await wait(250);
  const source = document.querySelector(".share-source");
  if (!source) return { error: "picker did not list sources" };
  source.click();
  await wait(300);
  ui.marcar("with-audio", true);
  ui.clicar("confirm-sharing");
  for (let i = 0; i < 60 && !state.screenSharing; i += 1) await wait(250);
  await wait(500);

  if (!state.systemAudioStream?.getAudioTracks().length) {
    voice.stop();
    return { error: "did not capture system audio" };
  }

  result.exclusiveMode = share.audioExcludesSelf;

  // Measures what is REALLY going out to others (already with the gate, when
  // it exists), in two situations: with the app playing and in silence.
  const createMeter = (stream, sharedContext = null) => {
    if (!stream) return null;
    const analysis = sharedContext || new AudioContext();
    const analyser = analysis.createAnalyser();
    analyser.fftSize = 8192;
    if (sharedContext) stream.connect(analyser);
    else analysis.createMediaStreamSource(stream).connect(analyser);
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    const perBin = analysis.sampleRate / analyser.fftSize;
    const level = (hz) => {
      const center = Math.round(hz / perBin);
      let peak = -Infinity;
      for (let i = center - 2; i <= center + 2; i += 1)
        peak = Math.max(peak, spectrum[i]);
      return peak;
    };
    return {
      measure: async (rounds) => {
        let other = -Infinity;
        let own = -Infinity;
        for (let i = 0; i < rounds; i += 1) {
          await wait(80);
          analyser.getFloatFrequencyData(spectrum);
          other = Math.max(other, level(440));
          own = Math.max(own, level(880));
        }
        return {
          other: Number(other.toFixed(1)),
          own: Number(own.toFixed(1)),
        };
      },
      close: () => {
        if (sharedContext) stream.disconnect(analyser);
        else return analysis.close();
      },
    };
  };
  const meter = createMeter(state.systemAudioStream);
  const raw = createMeter(state.systemAudioRaw);
  const reference = createMeter(playback.master, audioContext);
  if (!meter) return { error: "no streamed audio meter" };

  // Gives the protection time to settle. Waiting for the GATE would be too early:
  // it closes almost immediately, and the canceller is still gathering estimates —
  // measuring here would measure the gate instead of mix-minus, which is what this mode tests.
  for (let i = 0; i < 60; i += 1) {
    if (share.audioExcludesSelf || mixMinus.relatorio?.reliable) break;
    await wait(250);
  }
  result.withAppPlaying = await meter.measure(25);
  result.rawWithAppPlaying = raw ? await raw.measure(25) : null;
  result.referenceWithAppPlaying = reference
    ? await reference.measure(25)
    : null;
  result.gainWithAppPlaying = Number((duck.gain?.gain.value ?? 1).toFixed(3));
  // Read with the sound still playing: stopped, the reference disappears and the gain drops to zero.
  result.report = mixMinus.relatorio || null;
  result.mixMinusReliable = Boolean(mixMinus.relatorio?.reliable);
  voice.stop();
  voice.disconnect();
  volume.disconnect();
  await wait(2000);
  result.withAppSilent = await meter.measure(25);
  result.gainSilent = Number((duck.gain?.gain.value ?? 1).toFixed(3));
  result.gateOpenWithAppPlaying = result.gainWithAppPlaying > 0.8;
  result.cancellationEffective = Boolean(
    result.report?.reliable && result.report.reductionDb >= 10,
  );
  const callDb = Number(result.withAppPlaying.own ?? -Infinity);
  const otherAppDb = Number(result.withAppPlaying.other ?? -Infinity);
  // Residual noise is evaluated by the volume and by the difference from the
  // shared audio, as in the return test between two participants.
  result.protected = result.exclusiveMode
    ? callDb < -40 && otherAppDb - callDb > 15
    : callDb < -40 &&
      otherAppDb - callDb > 15 &&
      (result.cancellationEffective || result.gainWithAppPlaying < 0.05);
  await Promise.all([meter.close(), raw?.close(), reference?.close()]);

  return result;
})();
