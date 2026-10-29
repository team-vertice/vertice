// Measures whether the transmission sound arrives in one piece, window to window, over a
// longer period of time. of one minute. Two rulers: `concealedSamples` counts the holes that
// WebRTC covered (package that did not arrive), and the crack detector (glued to the front of
// this script) takes the punch that already came within the sound of whoever sends it.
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
    await detector.colher(); // discards what came before the measurement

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
