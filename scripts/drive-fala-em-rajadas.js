// Fala em rajadas: ~3 s de tom e ~3 s de silêncio, para o outro lado ver a
// marca de "falando" acender e apagar.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "falante");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  await esperar(() => state.peers.size > 0);

  const fala = await acoes.falarTom(660, 0);
  if (!fala.tocando) return { erro: "o microfone não abriu" };
  await wait(3000);
  for (let i = 0; i < 8; i += 1) {
    acoes.definirVolumeDoTom(0.35);
    await wait(3000);
    acoes.definirVolumeDoTom(0);
    await wait(3000);
  }
  return { falou: true };
})();
