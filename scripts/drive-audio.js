// Walks the real flow: enters the room, opens the picker, chooses the first
// screen with system audio enabled and measures the captured level.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  ui.definir("entrada-nome", "teste");
  ui.clicar("botao-visitante");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("sala-PATIO"); i += 1)
    await wait(250);
  ui.clicar("sala-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  ui.clicar("botao-tela");
  await wait(2500);
  const first = document.querySelector(".share-source");
  if (!first) return { erro: "nenhuma fonte listada" };
  first.click();
  await wait(300);
  ui.marcar("com-audio", true);
  ui.clicar("confirmar-compartilhamento");
  for (let i = 0; i < 60 && !state.screenSharing; i += 1) await wait(250);
  await wait(500);

  const stream = state.systemAudioStream;
  const track = stream?.getAudioTracks()[0];
  const out = {
    compartilhando: state.screenSharing,
    temVideo: Boolean(state.screenStream?.getVideoTracks().length),
    temAudioDoSistema: Boolean(track),
    rotuloDoAudio: track?.label || null,
    // Audio sender 2 is the system one; checks that it was actually attached.
    tracksNoPeer: [...state.peers.values()].map((peer) =>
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
    out.ouviuOSistema = peak > 0.01;
    await ctx.close();
  }
  return out;
})();
