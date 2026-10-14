// Anfitrião da chamada de teste: entra na sala e compartilha tela + áudio do PC.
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
  // Espera as miniaturas chegarem em vez de apostar num tempo fixo.
  for (let i = 0; i < 60 && !document.querySelector(".share-source"); i += 1)
    await wait(250);
  const fonte = document.querySelector(".share-source");
  if (!fonte) return { erro: "seletor não listou fontes" };
  fonte.click();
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
