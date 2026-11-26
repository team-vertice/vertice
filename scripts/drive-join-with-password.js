// Guest: finds the room with a padlock, is turned away without a password, gets it wrong once and
// enters with the right password.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
  ui.definir("name-input", "visita");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-COFRE"), 80);
  r.viuCadeado = ui.existe("lock-COFRE");
  ui.clicar("room-COFRE");
  await waitFor(() => ui.existe("room-password-modal"), 40);
  r.pediuSenha = ui.existe("room-password-modal");
  r.entrouSemSenha = state.room?.code === "COFRE";

  ui.definir("join-password", "errada");
  ui.clicar("confirm-room-password");
  await waitFor(() => ui.existe("incorrect-password"), 40);
  r.avisouSenhaErrada = ui.existe("incorrect-password");
  r.continuaDeFora = state.room?.code !== "COFRE";

  ui.definir("join-password", "segredo");
  ui.clicar("confirm-room-password");
  await waitFor(() => state.room?.code === "COFRE", 60);
  r.entrouComSenhaCerta = state.room?.code === "COFRE";
  r.modalFechou = !ui.existe("room-password-modal");
  return r;
})();
