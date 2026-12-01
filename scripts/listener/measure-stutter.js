// Measures whether the transmission sound arrives in one piece, window to window, over a
// longer period of time. of one minute. Two rulers: `concealedSamples` counts the holes that
// WebRTC covered (package that did not arrive), and the crack detector (glued to the front of
// this script) takes the punch that already came within the sound of whoever sends it.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    await waitFor(() => ui.existe("name-input"), 80);
    ui.definir("name-input", "listener");
    ui.clicar("guest-button");
    if (!(await waitFor(() => state.authenticated))) return { error: "did not authenticate" };
    await waitFor(() => ui.elemento("room-PATIO"));
    ui.clicar("room-PATIO");
    if (!(await waitFor(() => state.room))) return { error: "did not join the room" };
    if (!(await waitFor(() => state.peers.size > 0))) return { error: "nobody in the room" };

    const [peerId, peer] = [...state.peers.entries()][0];
    const key = `${peerId}:stream`;
    if (!(await waitFor(() => playback.saidas.has(key), 160)))
      return { error: "the stream sound did not arrive" };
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

    const windowMs = Number(window.VERTICE_JANELA_MS || 5000);
    const total = Number(window.VERTICE_DURACAO_MS || 75000);
    const windows = [];
    let previous = await read();
    const start = performance.now();
    while (performance.now() - start < total) {
      await wait(windowMs);
      const current = await read();
      if (!previous || !current) return { error: "no track statistics", windows };
      const received = current.totalSamplesReceived - previous.totalSamplesReceived;
      const inventadas = current.concealedSamples - previous.concealedSamples;
      windows.push({
        aos_s: Math.round((performance.now() - start) / 1000),
        inventado_pct: received ? Number(((100 * inventadas) / received).toFixed(2)) : 100,
        eventos: current.concealmentEvents - previous.concealmentEvents,
        ...(await detector.colher()),
      });
      previous = current;
    }
    return { windows, gain: output.gain?.gain.value ?? null, context: playback.context.state };
  } catch (failure) {
    return { error: String(failure?.message || failure) };
  }
})();
