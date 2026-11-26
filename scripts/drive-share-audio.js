// Test call host: enters the room and shares screen + PC audio.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("sala-PATIO"); i += 1)
    await wait(250);
  ui.clicar("sala-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  ui.clicar("botao-tela");
  // Waits for the thumbnails to arrive instead of betting on a fixed time.
  for (let i = 0; i < 60 && !document.querySelector(".share-source"); i += 1)
    await wait(250);
  const source = document.querySelector(".share-source");
  if (!source) return { erro: "picker did not list sources" };
  source.click();
  await wait(300);
  ui.marcar("com-audio", true);
  ui.clicar("confirmar-compartilhamento");
  for (let i = 0; i < 60 && !state.screenSharing; i += 1) await wait(250);
  await wait(1500);
  return {
    compartilhando: state.screenSharing,
    temAudioDoSistema: Boolean(state.systemAudioStream?.getAudioTracks().length),
  };
})();
