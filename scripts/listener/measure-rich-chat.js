// Listener: checks markdown, YouTube, link preview, viewer and audio.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    await waitFor(() => ui.existe("name-input"), 80);
    ui.definir("name-input", "listener");
    ui.clicar("guest-button");
    await waitFor(() => state.authenticated);
    await waitFor(() => ui.elemento("room-PATIO"));
    ui.clicar("room-PATIO");
    await waitFor(() => state.room);
    await waitFor(() => Number(ui.texto("unread")) >= 5);
    ui.clicar("chat-button");
    await waitFor(() => document.querySelectorAll(".chat-item").length >= 5);
    const r = {};
    r.bold = document.querySelector(".chat-text strong")?.textContent ?? null;
    r.codeInText = document.querySelector(".chat-code-inline")?.textContent ?? null;
    r.coloredBlock = Boolean(document.querySelector(".chat-code-block .hljs-keyword"));
    r.youtubeCover = await waitFor(() => document.querySelector(".chat-embed-capa img")?.naturalWidth > 0, 40);
    r.preview = (await waitFor(() => document.querySelector('[data-testid="link-preview"]'), 60))
      ? document.querySelector('[data-testid="link-preview"]').innerText.replace(/\s+/g, " ")
      : null;
    // Visualizador.
    document.querySelector('[data-testid^="open-image-"]')?.click();
    await wait(400);
    const visor = document.querySelector('[data-testid="image-viewer"] .image-viewer-img');
    await waitFor(() => visor?.naturalWidth > 0, 20);
    r.viewer = visor ? `${visor.naturalWidth}x${visor.naturalHeight}` : null;
    if (window.VERTICE_SHOT_AGORA) await wait(10);
    // Audio: tap and skip.
    const audio = document.querySelector(".chat-audio");
    if (audio) {
      await audio.play().catch(() => {});
      await wait(800);
      audio.currentTime = 2;
      await wait(400);
      r.audio = { tocou: audio.currentTime > 0, pulouPara2s: Math.abs(audio.currentTime - 2) < 0.6, duracao: Number(audio.duration.toFixed(1)) };
      audio.pause();
    }
    return r;
  } catch (e) {
    return { error: String(e?.message || e) };
  }
})();
