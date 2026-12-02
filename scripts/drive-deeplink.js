// Used by test-deeplink.mjs: the link already selected the server and left
// ?sala=PATIO in the URL. Enter as guest and confirm the automatic join.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (condition, tries = 120) => {
    for (let i = 0; i < tries; i += 1) {
      if (condition()) return true;
      await wait(250);
    }
    return false;
  };
  await waitFor(() => ui.existe("name-input"), 120);
  ui.definir("name-input", "link");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated, 100);
  await waitFor(() => state.room?.code === "PATIO", 120);
  return {
    origin: location.origin,
    authenticated: state.authenticated,
    room: state.room?.code ?? null,
    socketOpen: state.socket?.readyState === WebSocket.OPEN,
  };
})();
