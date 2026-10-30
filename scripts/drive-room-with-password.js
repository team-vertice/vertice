// Room Owner: creates a room with a password through the interface and stays inside it —
// a user-created room disappears from the list when it empties, and the other client
// needs to find it.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
  ui.definir("entrada-nome", "marina");
  ui.clicar("botao-visitante");
  await waitFor(() => state.authenticated);

  // creates a room with a password through the interface
  ui.clicar("criar-sala");
  await wait(400);
  r.modalDeCriacao = ui.existe("modal-criar-sala");
  ui.definir("codigo-da-nova-sala", "COFRE");
  ui.clicar("sala-com-senha");
  await wait(200);
  ui.definir("senha-da-nova-sala", "segredo");
  await wait(200);
  ui.clicar("confirmar-nova-sala");
  await waitFor(() => state.room?.code === "COFRE", 60);
  r.entrouNaSalaCriada = state.room?.code === "COFRE";
  r.cadeadoNaLista = ui.existe("cadeado-COFRE");

  // Reports right away: the orchestrator kills this client as soon as the guest
  // finishes, and waiting for the end would lose the report.
  console.error("OWNER " + JSON.stringify(r));

  // And stays in the room: a user-created room disappears from the list when it empties,
  // and the other client needs to find it.
  await wait(120000);
  return r;
})();
