// WebRTC ponto-a-ponto e negociação de tracks.

function sincronizarVideoDoPeer(peerId) {
  const peer = state.peers.get(peerId);
  if (!peer) return removeRemoteVideo(peerId);
  if (!peer.screenSharing) return removeRemoteVideo(peerId);
  const track = peer.connection
    ?.getReceivers()
    .find((item) => item.track?.kind === "video")?.track;
  if (!track || track.readyState === "ended") return removeRemoteVideo(peerId);
  // Muda com painel já na tela: tela parada, mantém o último quadro.
  if (track.muted && !document.querySelector(`[data-media-peer="${peerId}"]`))
    return;
  showRemoteVideo(peer, peer.remoteStream);
}

function showRemoteVideo(peer, stream) {
  // Um evento atrasado não pode ressuscitar o painel de quem já saiu.
  if (!state.peers.has(peer.id)) return;
  let card = document.querySelector(`[data-media-peer="${peer.id}"]`);
  if (!card) {
    card = document.createElement("article");
    card.className = "remote-media-card";
    card.dataset.mediaPeer = peer.id;
    card.innerHTML = `
      <video autoplay playsinline muted></video>
      <div class="media-bar">
        <span class="media-name"></span>
        <span class="media-actions">
          <button type="button" class="media-button" data-media-volume title="Volume desta transmissão" aria-label="Volume desta transmissão">◍</button>
          <button type="button" class="media-button" data-media-fullscreen title="Tela cheia" aria-label="Tela cheia">⛶</button>
        </span>
      </div>`;
    card
      .querySelector("[data-media-volume]")
      .addEventListener("click", (evento) => {
        evento.stopPropagation();
        abrirPainelDeVolume(peer.id, evento.currentTarget);
      });
    card
      .querySelector("[data-media-fullscreen]")
      .addEventListener("click", () => alternarTelaCheia(card));
    card
      .querySelector("video")
      .addEventListener("dblclick", () => alternarTelaCheia(card));
    elements.remoteMediaGrid.append(card);
  }
  const video = card.querySelector("video");
  if (video.srcObject !== stream) video.srcObject = stream;
  video.play().catch(() => undefined);
  card.querySelector(".media-name").textContent =
    `${peer.name || "participante"} está compartilhando`;
  atualizarPalco();
}

function createPeer(peer, initiator) {
  if (peer.connection) return peer.connection;
  const connection = new RTCPeerConnection({ iceServers: state.iceServers });
  peer.connection = connection;
  peer.initiator = Boolean(initiator);
  connection.onconnectionstatechange = () => {
    // Limitar a banda antes da negociação terminar às vezes é recusado, então
    // reaplicamos quando a conexão fica de pé.
    if (connection.connectionState === "connected" && state.screenSharing)
      aplicarQualidadeDeEnvio(connection);
    if (connection.connectionState !== "failed") return;
    // Troca de rede derrubava a conexão em silêncio e o peer ficava mudo.
    console.warn(
      `Conexão com ${peer.name || peer.id} falhou; reiniciando ICE.`,
    );
    if (!peer.initiator) return;
    try {
      connection.restartIce();
    } catch {
      /* navegador sem restartIce: a oferta nova resolve */
    }
    createOffer(peer).catch(() => undefined);
  };
  connection.onicecandidate = ({ candidate }) =>
    candidate &&
    send({
      type: "signal",
      to: peer.id,
      signal: { type: "candidate", candidate },
    });
  connection.ontrack = ({ track, transceiver }) => {
    peer.remoteStream ||= new MediaStream();
    if (!peer.remoteStream.getTracks().some((item) => item.id === track.id))
      peer.remoteStream.addTrack(track);
    const stream = peer.remoteStream;
    if (track.kind === "audio") {
      // A ordem das m-lines é fixa (voz, depois som da transmissão), então dá
      // para saber qual é qual e dar um volume separado a cada uma.
      const canais = connection
        .getTransceivers()
        .filter(
          (item) =>
            (item.receiver.track?.kind || item.sender.track?.kind) === "audio",
        );
      const tipo = canais.indexOf(transceiver) === 1 ? "transmissao" : "voz";
      conectarAudioRemoto(peer, track, tipo);
      if (tipo === "transmissao") renderParticipants();
      return;
    }
    if (track.kind === "video") {
      const sincronizar = () => sincronizarVideoDoPeer(peer.id);
      track.addEventListener("unmute", sincronizar);
      track.addEventListener("mute", sincronizar);
      track.addEventListener("ended", () => removeRemoteVideo(peer.id));
      sincronizar();
    }
  };
  if (initiator)
    createOffer(peer).catch(() =>
      showToast("Não foi possível iniciar a conexão de áudio."),
    );
  return connection;
}

// Layout fixo das m-lines: áudio 0 = microfone, áudio 1 = som do sistema,
// vídeo 0 = tela. Assim trocar de fonte nunca exige renegociar.

function ensureTransceivers(connection) {
  if (connection.getTransceivers().length) return;
  connection.addTransceiver("audio", { direction: "sendrecv" });
  connection.addTransceiver("audio", { direction: "sendrecv" });
  connection.addTransceiver("video", { direction: "sendrecv" });
}

function transceiversOfKind(connection, kind) {
  const all = connection
    .getTransceivers()
    .filter(
      (transceiver) =>
        (transceiver.receiver.track?.kind || transceiver.sender.track?.kind) ===
        kind,
    );
  // Os associados (com mid) são os que estão de fato na negociação; ignorar
  // isso fazia as tracks irem parar em transceivers fantasma e o outro lado
  // recebia tudo mudo.
  const associated = all.filter((transceiver) => transceiver.mid !== null);
  return associated.length ? associated : all;
}

async function assignTrack(transceiver, track) {
  if (!transceiver) return;
  // Quem responde recebe transceivers "recvonly"; sem isto o áudio nunca sai.
  if (transceiver.direction !== "sendrecv") transceiver.direction = "sendrecv";
  await transceiver.sender.replaceTrack(track || null);
}

async function addLocalTracks(connection) {
  const audio = transceiversOfKind(connection, "audio");
  const video = transceiversOfKind(connection, "video");
  await assignTrack(audio[0], state.micStream?.getAudioTracks()[0]);
  await assignTrack(audio[1], state.systemAudioStream?.getAudioTracks()[0]);
  await assignTrack(video[0], state.screenStream?.getVideoTracks()[0]);
  if (state.screenSharing) await aplicarQualidadeDeEnvio(connection);
}

async function createOffer(peer) {
  const connection = createPeer(peer, false);
  ensureTransceivers(connection);
  await addLocalTracks(connection);
  const offer = await connection.createOffer();
  offer.sdp = ajustarSdpDoAudio(offer.sdp);
  await connection.setLocalDescription(offer);
  send({
    type: "signal",
    to: peer.id,
    signal: { type: "offer", description: connection.localDescription },
  });
}

async function handleSignal(id, signal) {
  if (!signal || typeof signal.type !== "string") return;
  let peer = state.peers.get(id);
  if (!peer) {
    peer = {
      id,
      name: "participante",
      initials: "?",
      muted: false,
      pendingCandidates: [],
    };
    state.peers.set(id, peer);
  }
  const connection = createPeer(peer, false);
  try {
    if (signal.type === "offer") {
      // Ofertas cruzadas: quem tem o id menor cede e faz rollback, o outro
      // ignora. Sem isso a conexão travava de vez em qualquer colisão.
      if (connection.signalingState !== "stable") {
        const polite = String(state.selfId) < String(id);
        if (!polite) return;
        await connection.setLocalDescription({ type: "rollback" });
      }
      await connection.setRemoteDescription(signal.description);
      await flushCandidates(peer);
      await addLocalTracks(connection);
      const answer = await connection.createAnswer();
      answer.sdp = ajustarSdpDoAudio(answer.sdp);
      await connection.setLocalDescription(answer);
      send({
        type: "signal",
        to: id,
        signal: { type: "answer", description: connection.localDescription },
      });
    } else if (signal.type === "answer") {
      if (connection.signalingState !== "have-local-offer") return;
      await connection.setRemoteDescription(signal.description);
      await flushCandidates(peer);
    } else if (signal.type === "candidate") {
      if (connection.remoteDescription)
        await connection.addIceCandidate(signal.candidate);
      else
        peer.pendingCandidates = [
          ...(peer.pendingCandidates || []),
          signal.candidate,
        ];
    }
  } catch (error) {
    console.error(`Sinal ${signal.type} de ${id} rejeitado:`, error);
  }
}

async function flushCandidates(peer) {
  const pending = peer.pendingCandidates || [];
  peer.pendingCandidates = [];
  for (const candidate of pending)
    await peer.connection
      .addIceCandidate(candidate)
      .catch((error) => console.warn("Candidato ICE descartado:", error));
}

Object.assign(globalThis, {
  sincronizarVideoDoPeer,
  showRemoteVideo,
  createPeer,
  ensureTransceivers,
  transceiversOfKind,
  assignTrack,
  addLocalTracks,
  createOffer,
  handleSignal,
  flushCandidates,
});
