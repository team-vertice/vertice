// Proves that TURN serves what the app needs: asks WebRTC to use it SOMENTE relay and check if
// “relay” candidates appear.
//
// A boots that goes up without error may still not report anything — wrong credential, door
// closed, wrong external address. Only the relay candidate proves it.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    await waitFor(() => ui.existe("name-input"), 80);
    ui.definir("name-input", "prova-turn");
    ui.clicar("guest-button");
    await waitFor(() => state.authenticated);

    const servers = await new Promise((resolve) => {
      const tentar = () => {
        const list = window.__iceConfig;
        if (list) return resolve(list);
        setTimeout(tentar, 200);
      };
      tentar();
    });

    const connection = new RTCPeerConnection({
      iceServers: servers,
      iceTransportPolicy: "relay",
    });
    const candidatos = [];
    const errors = [];
    connection.onicecandidate = (e) => {
      if (e.candidate?.candidate) candidatos.push(e.candidate.candidate);
    };
    connection.onicecandidateerror = (e) =>
      errors.push(`${e.errorCode} ${e.errorText} (${e.url})`);
    connection.addTransceiver("audio", { direction: "recvonly" });
    await connection.setLocalDescription(await connection.createOffer());
    await waitFor(() => connection.iceGatheringState === "complete", 40);
    connection.close();

    const relays = candidatos.filter((c) => c.includes(" typ relay"));
    return {
      serversReceived: servers.map((s) => s.urls),
      hasTurnInConfig: servers.some((s) =>
        String(s.urls).includes("turn"),
      ),
      candidatos: candidatos.length,
      relays: relays.length,
      relayExample: relays[0] ? relays[0].slice(0, 90) : null,
      errors: errors.slice(0, 3),
    };
  } catch (failure) {
    return { error: String(failure?.message || failure) };
  }
})();
