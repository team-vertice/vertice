// Observes the "speaking" indicator: the other client emits a tone in bursts, and the
// border has to turn on and off along with it — both theirs and mine.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "observador");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  if (!(await esperar(() => state.peers.size > 0))) return { erro: "ninguém conectou" };
  const peer = [...state.peers.values()][0];
  const marcado = () =>
    ui.elemento(`participante-${peer.id}`)?.dataset.falando === "true";
  const euMarcado = () => ui.elemento("participante-local")?.dataset.falando === "true";

  const r = { peer: peer.name };
  // Before any sound, no one may be marked.
  await wait(1500);
  r.emSilencioNinguemMarcado = !marcado() && !euMarcado();

  // The other starts speaking in bursts of ~3 s with ~3 s of silence.
  r.acendeuQuandoFalou = await esperar(() => marcado(), 60);
  // Within a burst the indicator must not flicker.
  let piscou = false;
  for (let i = 0; i < 10; i += 1) {
    await wait(150);
    if (!marcado()) piscou = true;
  }
  r.ficouEstavelDuranteAFala = !piscou;
  r.apagouNoSilencio = await esperar(() => !marcado(), 40);
  r.acendeuDeNovo = await esperar(() => marcado(), 60);

  // I stay muted the whole time: my border must never light up.
  r.euNuncaMarquei = !euMarcado() && state.muted;
  return r;
})();
