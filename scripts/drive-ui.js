// Roteiro usado pelas capturas: entra com um nome longo de propósito (20
// caracteres sem espaço, o pior caso do grid) e abre uma sala.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  ui.definir("entrada-nome", "marianadossantosxy");
  ui.clicar("botao-visitante");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("sala-PATIO"); i += 1) await wait(250);
  ui.clicar("sala-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  return {
    autenticado: !ui.existe("modal-entrada"),
    sala: ui.texto("titulo-da-sala"),
    participantes: ui.texto("contagem"),
    controlesVisiveis: (() => {
      const rect = ui.elemento("botao-microfone").getBoundingClientRect();
      return rect.bottom <= window.innerHeight && rect.top >= 0;
    })(),
    documentoRola: document.documentElement.scrollHeight > window.innerHeight,
  };
})();
