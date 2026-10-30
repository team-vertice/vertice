// The listener "speaks": injects a 660 Hz tone as if it were their microphone.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    await waitFor(() => state.authenticated);
    await waitFor(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    await waitFor(() => state.room);
    await waitFor(() => state.peers.size > 0, 120);

    const fala = await acoes.falarTom(660);
    if (!fala.tocando) return { erro: "the microphone did not open" };
    await wait(45000);
    return { falou: true, peers: state.peers.size };
  } catch (failure) {
    return { erro: String(failure?.message || failure) };
  }
})();
