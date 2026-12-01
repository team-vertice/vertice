// Listener: plays the recorded voice and measures the signal on the app's master. Different
// from currentTime, this proves that the player fed the audible output.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "listener"); ui.clicar("guest-button");
  await waitFor(() => state.authenticated); await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO"); await waitFor(() => state.room);
  await waitFor(() => Number(ui.texto("unread")) >= 1); ui.clicar("chat-button");
  if (!(await waitFor(() => document.querySelector(".chat-audio")))) return { error: "no player appeared" };
  const audio = document.querySelector(".chat-audio");
  const ctx = playback.context; await ctx.resume();
  const an = ctx.createAnalyser(); an.fftSize = 2048; playback.master.connect(an);
  const wave = new Float32Array(an.fftSize); let peak = 0; let error = null;
  audio.onerror = () => (error = String(audio.error?.code));
  await audio.play().catch((e) => (error = e.message));
  for (let i = 0; i < 40; i++) { await wait(50); an.getFloatTimeDomainData(wave); for (const v of wave) peak = Math.max(peak, Math.abs(v)); }
  return { player: true, tocou: audio.currentTime > 0.5, picoNoGrafo: Number(peak.toFixed(3)), error: error };
})();
