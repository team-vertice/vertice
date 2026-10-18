// Cliente que sofre a queda: entra, deixa a conexão cair e deve voltar à mesma
// vaga sem perder a chamada.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "instavel");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  await esperar(() => state.peers.size > 0);
  // Espera a mídia do colega chegar: é a sobrevivência DELA que se quer provar,
  // e medir antes de existir daria zero dos dois lados.
  await esperar(
    () => ([...state.peers.values()][0]?.remoteStream?.getTracks().length ?? 0) > 0,
    80,
  );
  await wait(4000);

  const antes = {
    peers: state.peers.size,
    conexao: [...state.peers.values()][0]?.connection?.connectionState,
    tracks:
      [...state.peers.values()][0]?.remoteStream?.getTracks().length ?? 0,
  };

  state.socket.close();          // derruba só a sinalização
  await wait(1000);
  const duranteQueda = { peers: state.peers.size, reconectando: state.reconectando };

  await esperar(() => state.socket?.readyState === WebSocket.OPEN && !state.reconectando, 60);
  await wait(3000);
  const peer = [...state.peers.values()][0];
  return {
    antes,
    duranteQueda,
    depois: {
      peers: state.peers.size,
      sala: state.room?.code,
      conexao: peer?.connection?.connectionState,
      tracks: peer?.remoteStream?.getTracks().length ?? 0,
      mesmaConexao: antes.conexao === peer?.connection?.connectionState,
    },
  };
})();
