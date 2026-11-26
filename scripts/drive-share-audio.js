// Test call host: enters the room and shares screen + PC audio.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let u = 0; u < 80 && !ui.existe("name-input"); u += 1) await new Promise((r) => setTimeout(r, 250));
  ui.definir("name-input", "host");
  ui.clicar("guest-button");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("room-PATIO"); i += 1)
    await wait(250);
  ui.clicar("room-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  ui.clicar("screen-button");
  // Waits for the thumbnails to arrive instead of betting on a fixed time.
  for (let i = 0; i < 60 && !document.querySelector(".share-source"); i += 1)
    await wait(250);
  const source = document.querySelector(".share-source");
  if (!source) return { error: "picker did not list sources" };
  source.click();
  await wait(300);
  ui.marcar("with-audio", true);
  ui.clicar("confirm-sharing");
  for (let i = 0; i < 60 && !state.screenSharing; i += 1) await wait(250);
  await wait(1500);
  return {
    compartilhando: state.screenSharing,
    temAudioDoSistema: Boolean(state.systemAudioStream?.getAudioTracks().length),
  };
})();
