// Client that suffers the drop: enters, lets the connection drop and must return to the same
// seat without losing the call.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "instavel");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  await waitFor(() => state.peers.size > 0);
  // Waits for the colleague's media to arrive: it is ITS survival that is to be proven,
  // and measuring before it exists would give zero on both sides.
  await waitFor(
    () => ([...state.peers.values()][0]?.remoteStream?.getTracks().length ?? 0) > 0,
    80,
  );
  await wait(4000);

  const before = {
    peers: state.peers.size,
    connection: [...state.peers.values()][0]?.connection?.connectionState,
    tracks:
      [...state.peers.values()][0]?.remoteStream?.getTracks().length ?? 0,
  };

  state.socket.close();          // drops only the signaling
  await wait(1000);
  const duringDrop = { peers: state.peers.size, reconectando: state.reconectando };

  await waitFor(() => state.socket?.readyState === WebSocket.OPEN && !state.reconectando, 60);
  await wait(3000);
  const peer = [...state.peers.values()][0];
  return {
    before: before,
    duringDrop,
    after: {
      peers: state.peers.size,
      room: state.room?.code,
      connection: peer?.connection?.connectionState,
      tracks: peer?.remoteStream?.getTracks().length ?? 0,
      sameConnection: before.connection === peer?.connection?.connectionState,
    },
  };
})();
