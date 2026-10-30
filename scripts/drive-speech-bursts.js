// Speaks in bursts: ~3 s of tone and ~3 s of silence, so the other side sees the
// "speaking" indicator turn on and off.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "falante");
  ui.clicar("botao-visitante");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await waitFor(() => state.room);
  await waitFor(() => state.peers.size > 0);

  const fala = await acoes.falarTom(660, 0);
  if (!fala.tocando) return { erro: "the microphone did not open" };
  await wait(3000);
  for (let i = 0; i < 8; i += 1) {
    acoes.definirVolumeDoTom(0.35);
    await wait(3000);
    acoes.definirVolumeDoTom(0);
    await wait(3000);
  }
  return { falou: true };
})();
