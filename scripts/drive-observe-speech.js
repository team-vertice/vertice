// Observes the "speaking" indicator: the other client emits a tone in bursts, and the
// border has to turn on and off along with it — both theirs and mine.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "observer");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  if (!(await waitFor(() => state.peers.size > 0))) return { error: "nobody connected" };
  // Stay muted while observing: my own border must never light up.
  if (!state.muted) {
    ui.clicar("microphone-button");
    await waitFor(() => state.muted);
  }
  const peer = [...state.peers.values()][0];
  const marcado = () =>
    ui.elemento(`participant-${peer.id}`)?.dataset.speaking === "true";
  const euMarcado = () =>
    ui.elemento("participant-local")?.dataset.speaking === "true";

  const r = { peer: peer.name };
  // Before any sound, no one may be marked.
  await wait(1500);
  r.silentNobodyMarked = !marcado() && !euMarcado();

  // The other starts speaking in bursts of ~3 s with ~3 s of silence.
  r.acendeuQuandoFalou = await waitFor(() => marcado(), 60);
  // Within a burst the indicator must not flicker.
  let piscou = false;
  for (let i = 0; i < 10; i += 1) {
    await wait(150);
    if (!marcado()) piscou = true;
  }
  r.ficouEstavelDuranteAFala = !piscou;
  r.clearedInSilence = await waitFor(() => !marcado(), 40);
  r.litAgain = await waitFor(() => marcado(), 60);

  // I stay muted the whole time: my border must never light up.
  r.iWasNeverMarked = !euMarcado() && state.muted;
  return r;
})();
