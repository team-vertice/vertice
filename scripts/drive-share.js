// Opens the share picker for visual inspection.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (let u = 0; u < 80 && !ui.existe("name-input"); u += 1) await new Promise((r) => setTimeout(r, 250));
  ui.definir("name-input", "marina");
  ui.clicar("guest-button");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("room-PATIO"); i += 1)
    await wait(250);
  ui.clicar("room-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  ui.clicar("screen-button");
  await wait(2500);
  const sources = [...document.querySelectorAll(".share-source")];
  sources[0]?.click();
  await wait(200);
  return {
    selectorOpen: ui.existe("screen-selector"),
    fontes: sources.length,
    abas: [...document.querySelectorAll(".share-tab")].map((t) => t.textContent.trim()),
    saidasDeAudio: [...document.querySelectorAll('[data-testid="audio-output"] option')].map((o) => o.textContent),
    audioLigado: ui.elemento("with-audio").checked,
    outputFieldVisible: ui.existe("audio-output"),
    notaAudio: ui.texto("audio-note"),
  };
})();
