// Listener: plays the recorded voice and measures the signal on the app's master. Different
// from currentTime, this proves that the player fed the audible output.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "ouvinte"); ui.clicar("botao-visitante");
  await esperar(() => state.authenticated); await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO"); await esperar(() => state.room);
  await esperar(() => Number(ui.texto("nao-lidas")) >= 1); ui.clicar("botao-chat");
  if (!(await esperar(() => document.querySelector(".chat-audio")))) return { erro: "não apareceu player" };
  const audio = document.querySelector(".chat-audio");
  const ctx = playback.context; await ctx.resume();
  const an = ctx.createAnalyser(); an.fftSize = 2048; playback.master.connect(an);
  const onda = new Float32Array(an.fftSize); let pico = 0; let error = null;
  audio.onerror = () => (error = String(audio.error?.code));
  await audio.play().catch((e) => (error = e.message));
  for (let i = 0; i < 40; i++) { await wait(50); an.getFloatTimeDomainData(onda); for (const v of onda) pico = Math.max(pico, Math.abs(v)); }
  return { player: true, tocou: audio.currentTime > 0.5, picoNoGrafo: Number(pico.toFixed(3)), erro: error };
})();
