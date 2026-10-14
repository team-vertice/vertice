// Observa a marca de "falando": o outro cliente emite um tom em rajadas, e a
// borda tem que acender e apagar junto — a dele e a minha.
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
  // Antes de qualquer som ninguém pode estar marcado.
  await wait(1500);
  r.emSilencioNinguemMarcado = !marcado() && !euMarcado();

  // O outro começa a falar em rajadas de ~3 s com ~3 s de silêncio.
  r.acendeuQuandoFalou = await esperar(() => marcado(), 60);
  // Dentro de uma rajada a marca não pode piscar.
  let piscou = false;
  for (let i = 0; i < 10; i += 1) {
    await wait(150);
    if (!marcado()) piscou = true;
  }
  r.ficouEstavelDuranteAFala = !piscou;
  r.apagouNoSilencio = await esperar(() => !marcado(), 40);
  r.acendeuDeNovo = await esperar(() => marcado(), 60);

  // Eu continuo mudo o tempo todo: minha borda nunca pode acender.
  r.euNuncaMarquei = !euMarcado() && state.muted;
  return r;
})();
