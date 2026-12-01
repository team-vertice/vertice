// Walks the real flow: enters the room, opens the picker, chooses the first
// screen with system audio enabled and measures the captured level.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (let u = 0; u < 80 && !ui.existe("name-input"); u += 1) await new Promise((r) => setTimeout(r, 250));
  ui.definir("name-input", "test");
  ui.clicar("guest-button");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("room-PATIO"); i += 1)
    await wait(250);
  ui.clicar("room-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  ui.clicar("screen-button");
  await wait(2500);
  const first = document.querySelector(".share-source");
  if (!first) return { error: "no source listed" };
  first.click();
  await wait(300);
  ui.marcar("with-audio", true);
  ui.clicar("confirm-sharing");
  for (let i = 0; i < 60 && !state.screenSharing; i += 1) await wait(250);
  await wait(500);

  const stream = state.systemAudioStream;
  const track = stream?.getAudioTracks()[0];
  const out = {
    sharing: state.screenSharing,
    hasVideo: Boolean(state.screenStream?.getVideoTracks().length),
    hasSystemAudio: Boolean(track),
    audioLabel: track?.label || null,
    // Audio sender 2 is the system one; checks that it was actually attached.
    tracksOnPeer: [...state.peers.values()].map((peer) =>
      peer.connection?.getSenders().map((sender) => sender.track?.kind || null),
    ),
  };
  if (track) {
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buffer = new Float32Array(analyser.fftSize);
    let peak = 0;
    for (let i = 0; i < 40; i += 1) {
      await wait(50);
      analyser.getFloatTimeDomainData(buffer);
      for (const value of buffer) peak = Math.max(peak, Math.abs(value));
    }
    out.picoDeAmplitude = Number(peak.toFixed(4));
    out.heardSystemAudio = peak > 0.01;
    await ctx.close();
  }
  return out;
})();
