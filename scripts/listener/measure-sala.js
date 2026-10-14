// Quem assiste: registra o painel de vídeo aparecendo, quantas vezes ele
// pisca, e se some quando o anfitrião troca de sala.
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
    const inicio = Date.now();
    // Acompanha 32s: tempo de o anfitrião compartilhar, ficar, e trocar de sala.
    while (Date.now() - inicio < 32000) {
      const visivel = Boolean(document.querySelector(".remote-media-card"));
      if (visivel !== visivelAntes) {
        out.transicoes.push(
          `${Math.round((Date.now() - inicio) / 1000)}s:${visivel ? "apareceu" : "sumiu"}`,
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
  } catch (erro) {
    return { ...out, erro: String(erro?.message || erro) };
  }
})();
