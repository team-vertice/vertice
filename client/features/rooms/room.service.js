// Salas e ciclo de vida dos participantes.

function renderRooms() {
  // A lista é reescrita a cada movimento de qualquer pessoa; sem isso o foco
  // do teclado voltava para o body no meio da navegação.
  const focused = document.activeElement?.dataset?.room;
  elements.roomList.innerHTML = state.rooms
    .map(
      (room) =>
        `<button class="room-button ${state.room?.code === room.code ? "active" : ""}" data-room="${escapeHtml(room.code)}"><span class="room-glyph">${escapeHtml(room.icon)}</span><span class="room-name">${escapeHtml(room.name)}</span><span class="room-count">${Number(room.count) || 0}</span></button>`,
    )
    .join("");
  elements.roomList.querySelectorAll("[data-room]").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.room?.code === button.dataset.room) return;
      joinRoom(button.dataset.room);
    });
    if (button.dataset.room === focused) button.focus();
  });
}

function renderRoom() {
  document.body.classList.add("in-room");
  elements.roomTitle.textContent = state.room.name;
  elements.roomDescription.textContent = state.room.description;
  elements.roomCode.textContent = state.room.code;
  elements.welcomeTitle.textContent = `Encontre seu ritmo em ${state.room.name.toLowerCase()}.`;
  renderRooms();
  renderParticipants();
  showToast(`Você entrou em ${state.room.name}. Código: ${state.room.code}`);
}

function addPeer(incoming) {
  if (!incoming?.id || incoming.id === state.selfId) return null;
  const existing = state.peers.get(incoming.id);
  // Mesclar, nunca substituir: o objeto que vem do servidor não carrega a
  // RTCPeerConnection nem a fila de candidatos, e sobrescrevê-las deixava o
  // áudio em mão única.
  const peer = Object.assign(existing || { pendingCandidates: [] }, incoming);
  peer.initials = getInitials(peer.name || "participante");
  aplicarVolumesDoPeer(peer.id);
  state.peers.set(peer.id, peer);
  sincronizarVideoDoPeer(peer.id);
  renderParticipants();
  return peer;
}

function removePeer(id) {
  const peer = state.peers.get(id);
  peer?.connection?.close();
  state.peers.delete(id);
  removeRemoteAudio(id);
  removeRemoteVideo(id);
  renderParticipants();
}

function removeRemoteAudio(id) {
  removerAudioRemoto(id);
}

function removeRemoteVideo(id) {
  const card = document.querySelector(`[data-media-peer="${id}"]`);
  if (!card) return;
  if (document.fullscreenElement === card) document.exitFullscreen();
  card.querySelector("video").srcObject = null;
  card.remove();
  atualizarPalco();
}

function teardownPeers() {
  state.peers.forEach((peer) => peer.connection?.close());
  state.peers.clear();
  new Set(
    [...document.querySelectorAll("audio[data-peer]")].map(
      (audio) => audio.dataset.peer,
    ),
  ).forEach(removeRemoteAudio);
  elements.remoteMediaGrid.innerHTML = "";
  renderParticipants();
}

function joinRoom(code) {
  if (!state.authenticated)
    return showToast("Entre com um nome antes de escolher uma sala.");
  send({ type: "join-room", code });
}

function createRoom() {
  if (!state.authenticated)
    return showToast("Entre com um nome antes de criar uma sala.");
  send({ type: "create-room" });
}

function leaveRoom() {
  send({ type: "leave-room" });
  teardownPeers();
  state.room = null;
  state.rejoinCode = null;
  if (state.screenSharing) stopScreen();
  state.micStream?.getTracks().forEach((track) => track.stop());
  state.micSource?.getTracks().forEach((track) => track.stop());
  state.micStream = null;
  state.micSource = null;
  state.muted = true;
  updatePresence();
  updateControls();
  renderRooms();
  document.body.classList.remove("in-room");
  elements.roomTitle.textContent = "Nenhuma sala";
  elements.roomDescription.textContent = "escolha uma sala na barra lateral";
  elements.welcomeTitle.textContent = "Encontre seu ritmo.";
  elements.roomCode.textContent = "---";
  elements.connectionStatus.textContent = "Você saiu da sala";
  elements.connectionDetail.textContent = "escolha outra sala para continuar";
}

Object.assign(globalThis, {
  renderRooms,
  renderRoom,
  addPeer,
  removePeer,
  removeRemoteAudio,
  removeRemoteVideo,
  teardownPeers,
  joinRoom,
  createRoom,
  leaveRoom,
});
