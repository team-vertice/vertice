// Desktop client connected to an external server: must work the same,
// including the capture bridge (which is released only for the server origin).
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // desktopCapturer can block under some headless/portal combinations; the
  // test must report the result instead of leaving the whole suite waiting.
  const withTimeout = (promise, ms) =>
    Promise.race([
      Promise.resolve(promise).catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(null), ms)),
    ]);
  for (let u = 0; u < 80 && !ui.existe("name-input"); u += 1) await new Promise((r) => setTimeout(r, 250));
  ui.definir("name-input", "remoto");
  ui.clicar("guest-button");
  for (let i = 0; i < 40 && !state.authenticated; i += 1) await wait(250);
  for (let i = 0; i < 40 && !ui.elemento("room-PATIO"); i += 1)
    await wait(250);
  ui.clicar("room-PATIO");
  for (let i = 0; i < 40 && !state.room; i += 1) await wait(250);
  const fontes = await withTimeout(window.vertice?.listSources?.(), 8000);
  return {
    origin: location.origin,
    authenticated: state.authenticated,
    room: state.room?.code ?? null,
    socketOpen: state.socket?.readyState === WebSocket.OPEN,
    // The bridge is allowed for this origin when it answers; a headless
    // session may legitimately have no screens to enumerate.
    bridgeWorks: Boolean(fontes) && fontes.error !== "unauthorized origin",
    sourceCount: fontes?.sources?.length ?? null,
    sourcesError: fontes?.error ?? null,
  };
})();
