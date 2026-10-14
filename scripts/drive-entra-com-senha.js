// Visitante: encontra a sala com cadeado, é barrado sem senha, erra uma vez e
// entra com a senha certa.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
  ui.definir("entrada-nome", "visita");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-COFRE"), 80);
  r.viuCadeado = ui.existe("cadeado-COFRE");
  ui.clicar("sala-COFRE");
  await esperar(() => ui.existe("modal-senha-da-sala"), 40);
  r.pediuSenha = ui.existe("modal-senha-da-sala");
  r.entrouSemSenha = state.room?.code === "COFRE";

  ui.definir("senha-para-entrar", "errada");
  ui.clicar("confirmar-senha-da-sala");
  await esperar(() => ui.existe("senha-incorreta"), 40);
  r.avisouSenhaErrada = ui.existe("senha-incorreta");
  r.continuaDeFora = state.room?.code !== "COFRE";

  ui.definir("senha-para-entrar", "segredo");
  ui.clicar("confirmar-senha-da-sala");
  await esperar(() => state.room?.code === "COFRE", 60);
  r.entrouComSenhaCerta = state.room?.code === "COFRE";
  r.modalFechou = !ui.existe("modal-senha-da-sala");
  return r;
})();
