// Mede se o som da transmissão chega inteiro, janela a janela, ao longo de mais
// de um minuto. Duas réguas: `concealedSamples` conta os buracos que o WebRTC
// tapou (pacote que não chegou), e o detector de estalos (colado na frente
// deste roteiro) pega o picote que já veio dentro do som de quem envia.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    if (!(await esperar(() => state.authenticated))) return { erro: "não autenticou" };
    await esperar(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    if (!(await esperar(() => state.room))) return { erro: "não entrou na sala" };
    if (!(await esperar(() => state.peers.size > 0))) return { erro: "ninguém na sala" };

    const [peerId, peer] = [...state.peers.entries()][0];
    const key = `${peerId}:transmissao`;
    if (!(await esperar(() => playback.saidas.has(key), 160)))
      return { erro: "o som da transmissão não chegou" };
    const output = playback.saidas.get(key);
    const trilha = output.elemento.srcObject.getAudioTracks()[0];
    // Estalos no que a pessoa ouviria, medidos no grafo depois do volume.
    const detector = await instalarDetector(playback.context, output.ganho);
    await detector.colher(); // descarta o que veio antes da medição

    const ler = async () => {
      const relatorio = await peer.connection.getStats();
      for (const s of relatorio.values())
        if (s.type === "inbound-rtp" && s.kind === "audio" && s.trackIdentifier === trilha.id)
          return s;
      return null;
    };

    const janelaMs = Number(window.VERTICE_JANELA_MS || 5000);
    const total = Number(window.VERTICE_DURACAO_MS || 75000);
    const janelas = [];
    let anterior = await ler();
    const start = performance.now();
    while (performance.now() - start < total) {
      await wait(janelaMs);
      const atual = await ler();
      if (!anterior || !atual) return { erro: "sem estatística da trilha", janelas };
      const received = atual.totalSamplesReceived - anterior.totalSamplesReceived;
      const inventadas = atual.concealedSamples - anterior.concealedSamples;
      janelas.push({
        aos_s: Math.round((performance.now() - start) / 1000),
        inventado_pct: received ? Number(((100 * inventadas) / received).toFixed(2)) : 100,
        eventos: atual.concealmentEvents - anterior.concealmentEvents,
        ...(await detector.colher()),
      });
      anterior = atual;
    }
    return { janelas, ganho: output.ganho?.gain.value ?? null, contexto: playback.context.state };
  } catch (erro) {
    return { erro: String(erro?.message || erro) };
  }
})();
