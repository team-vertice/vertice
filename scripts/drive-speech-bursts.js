// Speaks in bursts: ~3 s of tone and ~3 s of silence, so the other side sees the
// "speaking" indicator turn on and off.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "speaker");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  await waitFor(() => state.peers.size > 0);
  // Joining starts the real microphone in parallel. Replacing the capture before that
  // settles can leave the app with the old stream, and the tone never reaches the chain.
  await waitFor(() => state.micStream || state.muted);

  const fala = await acoes.falarTom(660, 0);
  if (!fala.tocando) return { error: "the microphone did not open" };
  await wait(3000);
  for (let i = 0; i < 8; i += 1) {
    acoes.definirVolumeDoTom(0.35);
    await wait(3000);
    acoes.definirVolumeDoTom(0);
    await wait(3000);
  }
  return { falou: true };
})();
