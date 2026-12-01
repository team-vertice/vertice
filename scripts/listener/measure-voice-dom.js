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
  await waitFor(() => Number(ui.texto("unread")) >= 1);
  ui.clicar("chat-button");
  if (!(await waitFor(() => document.querySelector(".chat-audio")))) return { error: "no player appeared" };
  const audio = document.querySelector(".chat-audio");
  let error = null;
  audio.onerror = () => (error = `${audio.error?.code} ${audio.error?.message}`);
  await audio.play().catch((e) => (error = e.message));
  await wait(900);
  const before = audio.currentTime;
  audio.currentTime = 1.5;
  await wait(300);
  const style = getComputedStyle(audio);
  const caixa = audio.getBoundingClientRect();
  return {
    player: true,
    controles: audio.controls,
    tipo: audio.currentSrc || audio.src,
    duracao: Number(audio.duration.toFixed(2)),
    tocou: before > 0.2,
    pulou: Math.abs(audio.currentTime - 1.5) < 0.6,
    error: error,
    caixa: { width: Math.round(caixa.width), height: Math.round(caixa.height) },
    style: { display: style.display, visibility: style.visibility, opacity: style.opacity, color: style.color },
    html: audio.outerHTML,
  };
})();
