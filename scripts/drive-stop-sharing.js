// Host: shares, stops sharing (without leaving the room) and then
// changes rooms — the two paths where the panel got stuck on the other side.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (cond, n = 80) => {
    for (let i = 0; i < n; i += 1) { if (cond()) return true; await wait(250); }
    return false;
  };
  const r = {};
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "host");
  ui.clicar("guest-button");
  if (!(await waitFor(() => state.authenticated))) return { error: "did not authenticate" };
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  if (!(await waitFor(() => state.room))) return { error: "did not join" };

  ui.clicar("screen-button");
  if (!(await waitFor(() => document.querySelector(".share-source"), 120)))
    return { error: "no sources" };
  document.querySelector(".share-source").click();
  await wait(300);
  ui.marcar("with-audio", true);
  ui.clicar("confirm-sharing");
  if (!(await waitFor(() => state.screenSharing, 140))) return { error: "did not share" };
  if (!(await waitFor(() => state.peers.size > 0, 160))) return { error: "nobody connected" };

  await wait(9000);
  ui.clicar("screen-button");   // stops sharing
  await waitFor(() => !state.screenSharing);
  r.parouDeCompartilhar = !state.screenSharing;
  await wait(9000);

  ui.clicar("room-ESTUDIO");
  await waitFor(() => state.room?.code === "ESTUDIO");
  await wait(5000);
  r.roomAfter = state.room?.code;
  return r;
})();
