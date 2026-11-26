// Measures whether the transmission sound arrives in one piece, window to window, over a
// longer period of time. of one minute. Two rulers: `concealedSamples` counts the holes that
// WebRTC covered (package that did not arrive), and the crack detector (glued to the front of
// this script) takes the punch that already came within the sound of whoever sends it.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    if (!(await waitFor(() => state.authenticated))) return { erro: "did not authenticate" };
    await waitFor(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    if (!(await waitFor(() => state.room))) return { erro: "did not join the room" };
    if (!(await waitFor(() => state.peers.size > 0))) return { erro: "nobody in the room" };

    const [peerId, peer] = [...state.peers.entries()][0];
    const key = `${peerId}:stream`;
    if (!(await waitFor(() => playback.saidas.has(key), 160)))
      return { erro: "the stream sound did not arrive" };
    const output = playback.saidas.get(key);
    const trilha = output.element.srcObject.getAudioTracks()[0];
    // Stutters in what the person would hear, measured in the graph after volume.
    const detector = await instalarDetector(playback.context, output.gain);
    await detector.colher(); // discards what came before the measurement

    const read = async () => {
      const relatorio = await peer.connection.getStats();
      for (const s of relatorio.values())
        if (s.type === "inbound-rtp" && s.kind === "audio" && s.trackIdentifier === trilha.id)
          return s;
      return null;
    };

    const janelaMs = Number(window.VERTICE_JANELA_MS || 5000);
    const total = Number(window.VERTICE_DURACAO_MS || 75000);
    const janelas = [];
    let anterior = await read();
    const start = performance.now();
    while (performance.now() - start < total) {
      await wait(janelaMs);
      const atual = await read();
      if (!anterior || !atual) return { erro: "no track statistics", janelas };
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
    return { janelas, ganho: output.gain?.gain.value ?? null, contexto: playback.context.state };
  } catch (failure) {
    return { erro: String(failure?.message || failure) };
  }
})();
