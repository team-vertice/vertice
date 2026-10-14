// Anfitrião: compartilha, para de compartilhar (sem sair da sala) e depois
// troca de sala — os dois caminhos em que o painel ficava congelado do outro lado.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (cond, n = 80) => {
    for (let i = 0; i < n; i += 1) { if (cond()) return true; await wait(250); }
    return false;
  };
  const r = {};
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  if (!(await esperar(() => state.authenticated))) return { erro: "não autenticou" };
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  if (!(await esperar(() => state.room))) return { erro: "não entrou" };

  ui.clicar("botao-tela");
  if (!(await esperar(() => document.querySelector(".share-source"), 120)))
    return { erro: "sem fontes" };
  document.querySelector(".share-source").click();
  await wait(300);
  ui.marcar("com-audio", true);
  ui.clicar("confirmar-compartilhamento");
  if (!(await esperar(() => state.screenSharing, 140))) return { erro: "não compartilhou" };
  if (!(await esperar(() => state.peers.size > 0, 160))) return { erro: "ninguém conectou" };

  await wait(9000);
  ui.clicar("botao-tela");   // para de compartilhar
  await esperar(() => !state.screenSharing);
  r.parouDeCompartilhar = !state.screenSharing;
  await wait(9000);

  ui.clicar("sala-ESTUDIO");
  await esperar(() => state.room?.code === "ESTUDIO");
  await wait(5000);
  r.salaDepois = state.room?.code;
  return r;
})();
