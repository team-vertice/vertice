(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "ouvinte");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  await esperar(() => Number(ui.texto("nao-lidas")) >= 1);
  ui.clicar("botao-chat");
  if (!(await esperar(() => document.querySelector(".chat-audio")))) return { erro: "não apareceu player" };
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
    erro: error,
    caixa: { largura: Math.round(caixa.width), altura: Math.round(caixa.height) },
    estilo: { display: style.display, visibility: style.visibility, opacity: style.opacity, color: style.color },
    html: audio.outerHTML,
  };
})();
