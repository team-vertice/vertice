// Listener: tries to play each audio that arrived in the chat and tells what happened.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "listener");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  await waitFor(() => Number(ui.text("unread")) >= 2);
  ui.clicar("chat-button");
  await waitFor(() => document.querySelectorAll(".chat-item").length >= 2);
  await wait(500);
  const items = [...document.querySelectorAll(".chat-item")];
  const r = [];
  for (const item of items) {
    const audio = item.querySelector("audio");
    const link = item.querySelector(".chat-file");
    const info = { text: item.innerText.replace(/\s+/g, " ").slice(0, 60), hasPlayer: Boolean(audio), becomesDownload: Boolean(link) };
    if (audio) {
      let error = null; audio.onerror = () => (error = audio.error?.code + " " + audio.error?.message);
      try { await audio.play(); } catch (e) { error = e.message; }
      await wait(1500);
      info.played = audio.currentTime > 0.3;
      info.duration = audio.duration;
      info.skipped = (() => { try { audio.currentTime = 0.5; return Math.abs(audio.currentTime - 0.5) < 0.2; } catch { return false; } })();
      info.error = error;
      audio.pause();
    }
    r.push(info);
  }
  return r;
})();
