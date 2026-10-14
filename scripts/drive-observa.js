// O outro lado: registra se em algum momento viu o colega sair.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "estavel");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  await esperar(() => state.peers.size > 0, 160);
  // Produz voz: é a mídia cuja sobrevivência à queda da sinalização se quer
  // provar. Sem microfone aberto o SFU não cria trilha nenhuma, e não haveria
  // o que medir.
  await acoes.falarTom(440, 0.25);
  await wait(1500);

  const linha = [];
  let viuSair = false;
  for (let i = 0; i < 100; i += 1) {
    await wait(300);
    const n = state.peers.size;
    if (linha[linha.length - 1] !== n) linha.push(n);
    if (n === 0) viuSair = true;
  }
  return { viuSair, sequenciaDePeers: linha, peersNoFim: state.peers.size };
})();
