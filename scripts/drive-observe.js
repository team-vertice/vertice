// The other side: records whether at any point it saw the colleague leave.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "estavel");
  ui.clicar("botao-visitante");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await waitFor(() => state.room);
  await waitFor(() => state.peers.size > 0, 160);
  // Produces voice: it is the media whose survival through the signaling drop is to be
  // proven. Without an open microphone the SFU creates no track, and there would be
  // nothing to measure.
  await acoes.falarTom(440, 0.25);
  await wait(1500);

  const linha = [];
  let viuSair = false;
  for (let i = 0; i < 100; i += 1) {
    await wait(300);
    const n = state.peers.size;
    if (linha[linha.length - 1] !== n) linha.push(n);
    if (n === 0) viuSair = true;
  }
  return { viuSair, sequenciaDePeers: linha, peersNoFim: state.peers.size };
})();
