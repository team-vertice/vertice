// Guest: finds the room with a padlock, is turned away without a password, gets it wrong once and
// enters with the right password.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
  ui.definir("entrada-nome", "visita");
  ui.clicar("botao-visitante");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("sala-COFRE"), 80);
  r.viuCadeado = ui.existe("cadeado-COFRE");
  ui.clicar("sala-COFRE");
  await waitFor(() => ui.existe("modal-senha-da-sala"), 40);
  r.pediuSenha = ui.existe("modal-senha-da-sala");
  r.entrouSemSenha = state.room?.code === "COFRE";

  ui.definir("senha-para-entrar", "errada");
  ui.clicar("confirmar-senha-da-sala");
  await waitFor(() => ui.existe("senha-incorreta"), 40);
  r.avisouSenhaErrada = ui.existe("senha-incorreta");
  r.continuaDeFora = state.room?.code !== "COFRE";

  ui.definir("senha-para-entrar", "segredo");
  ui.clicar("confirmar-senha-da-sala");
  await waitFor(() => state.room?.code === "COFRE", 60);
  r.entrouComSenhaCerta = state.room?.code === "COFRE";
  r.modalFechou = !ui.existe("modal-senha-da-sala");
  return r;
})();
