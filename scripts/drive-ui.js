// Script used by the screenshots: enters with a deliberately long name (20
// characters without spaces, the worst case for the grid) and opens a room.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (let u = 0; u < 80 && !ui.existe("name-input"); u += 1) await new Promise((r) => setTimeout(r, 250));
  ui.definir("name-input", "marianadossantosxy");
  ui.clicar("guest-button");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("room-PATIO"); i += 1) await wait(250);
  ui.clicar("room-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  return {
    authenticated: !ui.existe("login-modal"),
    room: ui.texto("room-title"),
    participants: ui.texto("count"),
    controlsVisible: (() => {
      const rect = ui.elemento("microphone-button").getBoundingClientRect();
      return rect.bottom <= window.innerHeight && rect.top >= 0;
    })(),
    documentScrolls: document.documentElement.scrollHeight > window.innerHeight,
  };
})();
