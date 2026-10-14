// Abre o seletor de compartilhamento para inspeção visual.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  ui.definir("entrada-nome", "marina");
  ui.clicar("botao-visitante");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("sala-PATIO"); i += 1)
    await wait(250);
  ui.clicar("sala-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  ui.clicar("botao-tela");
  await wait(2500);
  const sources = [...document.querySelectorAll(".share-source")];
  sources[0]?.click();
  await wait(200);
  return {
    seletorAberto: ui.existe("seletor-de-tela"),
    fontes: sources.length,
    abas: [...document.querySelectorAll(".share-tab")].map((t) => t.textContent.trim()),
    saidasDeAudio: [...document.querySelectorAll('[data-testid="saida-de-audio"] option')].map((o) => o.textContent),
    audioLigado: ui.elemento("com-audio").checked,
    campoSaidaVisivel: ui.existe("saida-de-audio"),
    notaAudio: ui.texto("nota-do-audio"),
  };
})();
