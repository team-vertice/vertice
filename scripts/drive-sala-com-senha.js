// Dono da sala: cria uma sala com senha pela interface e fica dentro dela —
// sala criada por usuário some da lista quando esvazia, e o outro cliente
// precisa encontrá-la.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
  ui.definir("entrada-nome", "marina");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);

  // cria uma sala com senha pela interface
  ui.clicar("criar-sala");
  await wait(400);
  r.modalDeCriacao = ui.existe("modal-criar-sala");
  ui.definir("codigo-da-nova-sala", "COFRE");
  ui.clicar("sala-com-senha");
  await wait(200);
  ui.definir("senha-da-nova-sala", "segredo");
  await wait(200);
  ui.clicar("confirmar-nova-sala");
  await esperar(() => state.room?.code === "COFRE", 60);
  r.entrouNaSalaCriada = state.room?.code === "COFRE";
  r.cadeadoNaLista = ui.existe("cadeado-COFRE");

  // Relata já: quem orquestra derruba este cliente assim que o visitante
  // terminar, e esperar o fim perderia o relato.
  console.error("DONO " + JSON.stringify(r));

  // E fica na sala: uma sala criada por usuário some da lista quando esvazia,
  // e o outro cliente precisa encontrá-la.
  await wait(120000);
  return r;
})();
