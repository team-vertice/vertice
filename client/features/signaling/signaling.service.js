// Sinalização: WebSocket, autenticação de sessão e mensagens do servidor.

function send(message) {
  if (state.socket?.readyState === WebSocket.OPEN)
    return state.socket.send(JSON.stringify(message));
  // Antes a mensagem era descartada em silêncio e a interface parecia travada.
  showToast("Sem conexão com o servidor. Tentando reconectar...");
}

function connect() {
  state.socket = createSocket(signalingUrl());
  state.socket.addEventListener("open", () => {
    if (!state.credentials) {
      elements.connectionStatus.textContent = "Servidor conectado";
      elements.connectionDetail.textContent = "escolha uma sala para começar";
      return;
    }
    // Reconexão: o servidor não sabe mais quem somos. Nos reapresentamos e
    // voltamos para a sala, senão o app fica vivo na tela e morto na rede.
    send(state.credentials);
    if (state.rejoinCode) send({ type: "join-room", code: state.rejoinCode });
  });
  state.socket.addEventListener("message", ({ data }) => {
    try {
      handleMessage(JSON.parse(data));
    } catch (error) {
      console.error("Mensagem do servidor ignorada:", error);
    }
  });
  state.socket.addEventListener("close", () => {
    // As conexões P2P antigas morreram junto com a sinalização.
    state.rejoinCode = state.room?.code || state.rejoinCode;
    teardownPeers();
    elements.connectionStatus.textContent = "Servidor desconectado";
    elements.connectionDetail.textContent = "tentando reconectar...";
    setTimeout(connect, 1800);
  });
}

function handleMessage(message) {
  if (message.type === "session") {
    state.selfId = message.id;
    return;
  }
  if (message.type === "ice-config") {
    state.iceServers = message.servers;
    return;
  }
  if (message.type === "rooms") {
    state.rooms = message.rooms;
    renderRooms();
    return;
  }
  if (message.type === "authenticated") {
    state.authenticated = true;
    state.name = message.name;
    state.account = message.account;
    localStorage.setItem("vertice-name", state.name);
    elements.profileName.textContent = state.name;
    elements.modalBackdrop.hidden = true;
    elements.connectionStatus.textContent = "Escolha uma sala";
    elements.connectionDetail.textContent =
      "compartilhe o código com seus amigos";
    showToast(
      message.account
        ? `Conta ${state.name} conectada.`
        : `Olá, ${state.name}.`,
    );
    return;
  }
  if (message.type === "auth-error") {
    state.credentials = null;
    elements.modalBackdrop.hidden = false;
    return showToast(message.message);
  }
  if (message.type === "room-created") {
    // O servidor já coloca quem criou dentro da sala; só esperamos room-joined.
    showToast(`Sala ${message.code} criada.`);
    return;
  }
  if (message.type === "room-joined") {
    // Trocar de sala precisa desmontar a anterior: antes os peers antigos
    // ficavam no grid e as conexões vazavam.
    teardownPeers();
    state.room = message.room;
    state.rejoinCode = message.room.code;
    message.peers.forEach((incoming) => {
      const peer = addPeer(incoming);
      if (peer) createPeer(peer, true);
    });
    renderRoom();
    // O servidor não adivinha nosso estado de microfone/tela: contamos a ele.
    updatePresence();
    updateControls();
    return;
  }
  if (message.type === "peer-joined") {
    addPeer(message.peer);
    renderParticipants();
    return;
  }
  if (message.type === "peer-updated") {
    addPeer(message.peer);
    renderParticipants();
    return;
  }
  if (message.type === "peer-left") {
    removePeer(message.id);
    return;
  }
  if (message.type === "signal") {
    handleSignal(message.from, message.signal);
    return;
  }
  if (message.type === "error") showToast(message.message);
}

Object.assign(globalThis, { send, connect, handleMessage });
