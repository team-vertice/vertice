// Guest: finds the room with a padlock, is turned away without a password, gets it wrong once and
// enters with the right password.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "visitor");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-COFRE"), 80);
  r.sawLock = ui.existe("lock-COFRE");
  ui.clicar("room-COFRE");
  await waitFor(() => ui.existe("room-password-modal"), 40);
  r.askedPassword = ui.existe("room-password-modal");
  r.joinedWithoutPassword = state.room?.code === "COFRE";

  ui.definir("join-password", "errada");
  ui.clicar("confirm-room-password");
  await waitFor(() => ui.existe("incorrect-password"), 40);
  r.warnedWrongPassword = ui.existe("incorrect-password");
  r.stillOutside = state.room?.code !== "COFRE";

  ui.definir("join-password", "segredo");
  ui.clicar("confirm-room-password");
  await waitFor(() => state.room?.code === "COFRE", 60);
  r.joinedWithCorrectPassword = state.room?.code === "COFRE";
  r.modalClosed = !ui.existe("room-password-modal");
  return r;
})();
