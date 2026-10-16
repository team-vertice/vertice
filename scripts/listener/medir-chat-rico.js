// Ouvinte: confere markdown, YouTube, prévia de link, visualizador e áudio.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    await esperar(() => state.authenticated);
    await esperar(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    await esperar(() => state.room);
    await esperar(() => Number(ui.texto("nao-lidas")) >= 5);
    ui.clicar("botao-chat");
    await esperar(() => document.querySelectorAll(".chat-item").length >= 5);
    const r = {};
    r.negrito = document.querySelector(".chat-text strong")?.textContent ?? null;
    r.codigoNoTexto = document.querySelector(".chat-code-inline")?.textContent ?? null;
    r.blocoColorido = Boolean(document.querySelector(".chat-code-block .hljs-keyword"));
    r.capaDoYoutube = await esperar(() => document.querySelector(".chat-embed-capa img")?.naturalWidth > 0, 40);
    r.previa = (await esperar(() => document.querySelector('[data-testid="previa-de-link"]'), 60))
      ? document.querySelector('[data-testid="previa-de-link"]').innerText.replace(/\s+/g, " ")
      : null;
    // Visualizador.
    document.querySelector('[data-testid^="abrir-imagem-"]')?.click();
    await wait(400);
    const visor = document.querySelector('[data-testid="visualizador-de-imagem"] .image-viewer-img');
    await esperar(() => visor?.naturalWidth > 0, 20);
    r.visualizador = visor ? `${visor.naturalWidth}x${visor.naturalHeight}` : null;
    if (window.VERTICE_SHOT_AGORA) await wait(10);
    // Áudio: tocar e pular.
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
    return { erro: String(e?.message || e) };
  }
})();
