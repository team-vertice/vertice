// Who watches: records the video panel appearing, how many times it blinks, and disappears
// when the host changes rooms.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { transicoes: [] };
  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    await wait(1200);
    ui.clicar("sala-PATIO");
    await wait(1200);

    let visivelAntes = false;
    let apareceu = false;
    const start = Date.now();
    // Follows 32s: time for the host to share, stay, and change rooms.
    while (Date.now() - start < 32000) {
      const visivel = Boolean(document.querySelector(".remote-media-card"));
      if (visivel !== visivelAntes) {
        out.transicoes.push(
          `${Math.round((Date.now() - start) / 1000)}s:${visivel ? "apareceu" : "sumiu"}`,
        );
        visivelAntes = visivel;
        if (visivel) apareceu = true;
      }
      await wait(200);
    }

    const peer = [...state.peers.values()][0];
    out.cardApareceu = apareceu;
    out.cardVisivelNoFim = Boolean(document.querySelector(".remote-media-card"));
    out.peersNoFim = state.peers.size;
    out.participantesNaTela = [
      ...document.querySelectorAll(".participant-state"),
    ].map((e) => e.textContent.trim());
    out.peerCompartilhando = peer?.screenSharing ?? null;
    out.canaisDeAudio = [...playback.saidas.keys()].length;
    return out;
  } catch (failure) {
    return { ...out, erro: String(failure?.message || failure) };
  }
})();
