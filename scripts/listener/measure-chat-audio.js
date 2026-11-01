// Listener: tries to play each audio that arrived in the chat and tells what happened.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "ouvinte");
  ui.clicar("botao-visitante");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await waitFor(() => state.room);
  await waitFor(() => Number(ui.texto("nao-lidas")) >= 2);
  ui.clicar("botao-chat");
  await waitFor(() => document.querySelectorAll(".chat-item").length >= 2);
  await wait(500);
  const itens = [...document.querySelectorAll(".chat-item")];
  const r = [];
  for (const item of itens) {
    const audio = item.querySelector("audio");
    const link = item.querySelector(".chat-file");
    const info = { texto: item.innerText.replace(/\s+/g, " ").slice(0, 60), temPlayer: Boolean(audio), viraDownload: Boolean(link) };
    if (audio) {
      let error = null; audio.onerror = () => (error = audio.error?.code + " " + audio.error?.message);
      try { await audio.play(); } catch (e) { error = e.message; }
      await wait(1500);
      info.tocou = audio.currentTime > 0.3;
      info.duracao = audio.duration;
      info.pulou = (() => { try { audio.currentTime = 0.5; return Math.abs(audio.currentTime - 0.5) < 0.2; } catch { return false; } })();
      info.erro = error;
      audio.pause();
    }
    r.push(info);
  }
  return r;
})();
