// Host: shares in the Patio, waits for the other to connect, changes rooms.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (cond, n = 80) => {
    for (let i = 0; i < n; i += 1) { if (cond()) return true; await wait(250); }
    return false;
  };
  const r = {};
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  if (!(await waitFor(() => state.authenticated))) return { erro: "did not authenticate" };
  await waitFor(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  if (!(await waitFor(() => state.room))) return { erro: "did not join" };

  ui.clicar("botao-tela");
  if (!(await waitFor(() => document.querySelector(".share-source"), 120)))
    return { erro: "no sources" };
  document.querySelector(".share-source").click();
  await wait(300);
  ui.marcar("com-audio", true);
  ui.clicar("confirmar-compartilhamento");
  if (!(await waitFor(() => state.screenSharing, 140)))
    return { erro: "did not share" };

  if (!(await waitFor(() => state.peers.size > 0, 160)))
    return { ...r, erro: "nobody connected" };
  r.compartilhandoNoPatio = state.screenSharing;
  await wait(9000);

  // changes rooms while keeping sharing on
  ui.clicar("sala-ESTUDIO");
  await waitFor(() => state.room?.code === "ESTUDIO");
  await wait(6000);
  r.salaDepois = state.room?.code;
  r.aindaCompartilhando = state.screenSharing;
  r.peersDepois = state.peers.size;
  return r;
})();
