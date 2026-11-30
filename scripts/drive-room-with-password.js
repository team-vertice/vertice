// Room Owner: creates a room with a password through the interface and stays inside it —
// a user-created room disappears from the list when it empties, and the other client
// needs to find it.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const r = {};
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "marina");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);

  // creates a room with a password through the interface
  ui.clicar("create-room");
  await wait(400);
  r.creationModal = ui.existe("modal-create-room");
  ui.definir("new-room-code", "COFRE");
  ui.clicar("room-with-password");
  await wait(200);
  ui.definir("new-room-password", "segredo");
  await wait(200);
  ui.clicar("confirm-new-room");
  await waitFor(() => state.room?.code === "COFRE", 60);
  r.joinedCreatedRoom = state.room?.code === "COFRE";
  // The room list is sent separately; joining the room does not guarantee that
  // the sidebar has already received/rendered the lock.
  r.lockInList = await waitFor(() => ui.existe("lock-COFRE"), 40);

  // Reports right away: the orchestrator kills this client as soon as the guest
  // finishes, and waiting for the end would lose the report.
  console.error("OWNER " + JSON.stringify(r));

  // And stays in the room: a user-created room disappears from the list when it empties,
  // and the other client needs to find it.
  await wait(120000);
  return r;
})();
