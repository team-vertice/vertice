// O ouvinte "fala": injeta um tom de 660 Hz como se fosse o microfone dele.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    await esperar(() => state.authenticated);
    await esperar(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    await esperar(() => state.room);
    await esperar(() => state.peers.size > 0, 120);

    const fala = await acoes.falarTom(660);
    if (!fala.tocando) return { erro: "o microfone não abriu" };
    await wait(45000);
    return { falou: true, peers: state.peers.size };
  } catch (erro) {
    return { erro: String(erro?.message || erro) };
  }
})();
