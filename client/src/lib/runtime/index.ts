// Orchestration: connects signaling, WebRTC and audio to the interface stores.
//
// It's the only place that knows all the pieces. Features call actions from here
// and read the stores; none of them talk to lib/ directly.
import { STORAGE, DEFAULTS } from "@/config";
import { i18n, forcedLanguageFromUrl } from "@/i18n";
import { normalizeLanguage } from "@/i18n/languages";
import { translateServerMessage } from "@/lib/serverMessages";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useCommands } from "@/stores/commands";
import { useGroups } from "@/stores/groups";
import { usePeople } from "@/stores/people";
import { useStreaming } from "@/stores/streaming";
import { useVpn } from "@/stores/vpn";
import { useCamera } from "@/stores/camera";
import { useNotifications } from "@/stores/notifications";
import type { SoundNotice, Participant, ChannelType } from "@/types/domain";
import type { PresenceStatus } from "@/types/presence";
import type { CameraQuality } from "@/lib/webrtc/camera-quality";
import type { ServerMessage, RemotePeer } from "@/types/signaling-internal";
import { createAttentionActions } from "./attention";
import { createAudioActions, microphoneState } from "./audio";
import { createStreamingActions, streamingState } from "./streaming";
import { createCameraActions, cameraState } from "./camera";
import { keepNativeCall } from "@/lib/native/background";
import { playNotice } from "../audio/notices";
import {
  applyVolume,
  connectRemoteAudio,
  contextData,
  setOutput,
  setMasterVolume,
  releasePlayback,
  removeParticipant as removeAudioForParticipant,
} from "../audio/graph";
import {
  forgetName,
  rememberName,
  rememberedName,
} from "../identity/rememberedName";
import {
  scheduleRenewal,
  forgetRefresh,
  saveRefresh,
  readRefresh,
} from "../accounts/session";
import { SignalingClient } from "../signaling/client";
import { PeerManager } from "../webrtc/peers";
import { usableIceServers } from "../webrtc/ice";
import { whoToShowOnStage } from "../webrtc/stage";

export { shouldIgnoreOwnSound } from "./streaming";

type NoticeHandler = (message: string) => void;

const signaling = new SignalingClient();
let iceServers: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302"] },
  { urls: ["stun:stun.cloudflare.com:3478"] },
];

let notify: NoticeHandler = () => {};

// JWT renewal in server mode. Access lasts 15 minutes; we renewed 80% of the
// Deadline for fall never appears in the middle of an action.
let cancelRenewal: (() => void) | null = null;
let renewing = false;
let rememberSession = true;
/**
 * Room that needs to be re-entered after re-authenticating in server mode.
 */
let roomToReenter: string | null = null;

function stopRenewal(): void {
  cancelRenewal?.();
  cancelRenewal = null;
}

function renewNow(): void {
  const refresh = signaling.refreshToken;
  if (!refresh || renewing) return;
  renewing = true;
  signaling.send({ type: "renovar", refresh });
}

/**
 * Apply the language that came in the profile. The choice of account beats the choice of
 * device; the localStorage is updated for the next load already
 * open in the right language, even before the server responds.
 */
function applyProfileLanguage(
  profile: { language?: string | null } | null | undefined,
): void {
  // `?lang=` is a debugging/testing override and wins over the account choice.
  if (forcedLanguageFromUrl()) return;
  const language = normalizeLanguage(profile?.language);
  if (!language) return;
  localStorage.setItem(STORAGE.language, language);
  if (normalizeLanguage(i18n.resolvedLanguage) !== language)
    void i18n.changeLanguage(language);
}

function endSession(motivo: string | null): void {
  stopRenewal();
  renewing = false;
  signaling.token = null;
  signaling.seatToken = null;
  signaling.refreshToken = null;
  signaling.credentials = null;
  signaling.roomToResume = null;
  roomToReenter = null;
  forgetRefresh();
  // Without a session there is no room: loosen the media connections and the microphone.
  teardownPeers();
  stopMicrophone();
  void keepNativeCall(false);
  void cameraActions.stopCamera();
  if (useStreaming.getState().sharing) void stopStreaming();
  const call = useCall.getState();
  call.clearSession();
  // Who sees a channel (and its bot commands) and who organizes the
  // groups change with the account.
  usePeople.getState().clear();
  useCommands.getState().clear();
  useGroups.getState().forget();
  if (motivo) call.setSessionExpired(motivo);
}

function rejoinRoomSePreciso(): void {
  if (!roomToReenter) return;
  const codigo = roomToReenter;
  roomToReenter = null;
  signaling.send({
    type: "join-room",
    code: codigo,
    password: roomPasswords.get(codigo),
  });
}

function syncCamera(peerId: string): void {
  const fluxo = peers.get(peerId)?.cameraStream ?? null;
  const tem = Boolean(
    fluxo?.getVideoTracks().some((track) => track.readyState !== "ended"),
  );
  useCamera.getState().setRemote(peerId, tem ? fluxo : null);
}

const peers = new PeerManager({
  // Bot does not receive media: the list of participants (the `bot`
  // chega junto do peer em `room-joined`/`peer-joined`).
  isBot: (peerId) =>
    Boolean(useCall.getState().participants.find((p) => p.id === peerId)?.bot),
  hasRemoteCamera: (peerId) =>
    Boolean(
      useCall.getState().participants.find((p) => p.id === peerId)?.camera,
    ),
  iceServers: () => iceServers,
  quality: () => useStreaming.getState().quality,
  cameraQuality: () => useCamera.getState().quality,
  myId: () => useCall.getState().myId,
  localTracks: () => ({
    microphone: microphoneState.processed?.getAudioTracks()[0] ?? null,
    streamSound: streamingState.sound?.getAudioTracks()[0] ?? null,
    screen: streamingState.screenStream?.getVideoTracks()[0] ?? null,
    camera: cameraState.stream?.getVideoTracks()[0] ?? null,
  }),
  sendSignal: (to, signal) =>
    signaling.send({ type: "signal", to, signal }),
  onRemoteAudio: (peerId, track, type) => {
    connectRemoteAudio(peerId, track, type, () =>
      notify(i18n.t("runtime.clickToUnlockAudio")),
    );
    applyVolumesOf(peerId);
    if (type === "stream") updateStreams();
  },
  onVideoChange: (peerId) => updateStreams(),
  onCameraChange: (peerId) => syncCamera(peerId),
  onStateChange: (peerId, state) =>
    useCall.getState().updateParticipant(peerId, { connection: state }),
  onFailure: (peerId) => {
    const name =
      useCall.getState().participants.find((p) => p.id === peerId)?.name ??
      i18n.t("runtime.aParticipant");
    notify(
      i18n.t(
        hasTurn() ? "runtime.connectionRetry" : "runtime.connectionNoTurn",
        {
          nome: name,
        },
      ),
    );
  },
});

const acoesDeTransmissao = createStreamingActions({
  notify: (message) => notify(message),
  announcePresence: announcePresence,
  sound: playSound,
  updateTracks: () => peers.updateTracks(),
  getPeers: () => peers,
});

const acoesDeAudio = createAudioActions({
  notify: (message) => notify(message),
  announcePresence: announcePresence,
  sound: playSound,
  applyVolumesOf: applyVolumesOf,
  updateTracks: () => peers.updateTracks(),
});

const cameraActions = createCameraActions({
  notify: (message) => notify(message),
  announcePresence: announcePresence,
  updateTracks: () => peers.updateTracks(),
});

export const toggleCamera = (): Promise<void> =>
  cameraActions.toggleCamera();
export const stopCamera = (): Promise<void> => cameraActions.stopCamera();
export const listCameras = (): Promise<void> =>
  cameraActions.listDevices();
export const selectCamera = (id: string): Promise<void> =>
  cameraActions.selectDevice(id);
export const selectCameraQuality = (
  quality: CameraQuality,
): Promise<void> => cameraActions.selectQuality(quality);

export const hasTurn = (): boolean =>
  iceServers.some((server) =>
    ([] as string[])
      .concat(server.urls ?? [])
      .some((url) => String(url).startsWith("turn")),
  );

// Participants and remote audio.
function participantOf(
  peer: RemotePeer,
  anterior?: Participant,
): Participant {
  return {
    id: peer.id,
    // A partial `peer-updated` (or a logout race) may arrive without the name. Keep the
    // name we already had instead of renaming the person to "participant".
    name:
      peer.name?.trim() ||
      anterior?.name?.trim() ||
      peer.usuario?.trim() ||
      i18n.t("call.stage.participant"),
    account: peer.account,
    muted: peer.muted,
    sharing: peer.screenSharing,
    deafened: Boolean(peer.deafened),
    camera: Boolean(peer.camera),
    ...(peer.avatar ? { avatar: peer.avatar } : {}),
    ...(peer.avatarMime ? { avatarMime: peer.avatarMime } : {}),
    ...(peer.bot ? { bot: true } : {}),
    ...(peer.botoes?.length ? { buttons: peer.botoes } : {}),
    ...(peer.contaId ? { accountId: peer.contaId } : {}),
    ...(peer.usuario ? { userName: peer.usuario } : {}),
    ...(peer.cargo ? { role: peer.cargo } : {}),
    ...(peer.cargos?.length ? { roles: peer.cargos } : {}),
    serverMuted: Boolean(peer.serverMuted),
    serverDeafened: Boolean(peer.serverDeafened),
    vpn: Boolean(peer.vpn),
    vpnIp: peer.vpnIp ?? null,
  };
}

function applyVolumesOf(peerId: string): void {
  const call = useCall.getState();
  const audio = useAudio.getState();
  const participante = call.participants.find((p) => p.id === peerId);
  const name = participante?.name ?? "";
  const settings = audio.volumesOf(name);
  for (const tipo of ["voice", "stream"] as ChannelType[]) {
    // The server can force "muted" when the room denies speaking; the presence is enough
    // for the voice channel to stay silent even if a client keeps sending audio.
    const semVoz = tipo === "voice" && Boolean(participante?.muted);
    const volumeKey = tipo === "voice" ? "voz" : "transmissao";
    applyVolume(peerId, tipo, settings.silenciado || semVoz ? 0 : settings[volumeKey]);
  }
}

/**
 * The video board is governed by presence; the track only says if there is an image.
 *  The rule is in webrtc/stage.ts, with the why and the tests.
 */
function updateStreams(): void {
  const { participants: participantes } = useCall.getState();
  const noPalco = useStreaming.getState().streams;
  const candidatos = participantes.map((participante) => ({
    id: participante.id,
    sharing: participante.sharing,
    track: peers
      .get(participante.id)
      ?.connection.getReceivers()
      .find((item) => item.track?.kind === "video")?.track,
  }));
  useStreaming
    .getState()
    .setStreams(whoToShowOnStage(candidatos, noPalco));
}

function announcePresence(): void {
  const { muted: mudo, deafened: surdo } = useAudio.getState();
  signaling.send({
    type: "presence",
    muted: mudo,
    screenSharing: useStreaming.getState().sharing,
    deafened: surdo,
    camera: useCamera.getState().enabled,
  });
}

function playSound(event: SoundNotice, ligado = false): void {
  const { soundNotices } = useAudio.getState();
  void playNotice(event, soundNotices, ligado);
}

const acoesDeAtencao = createAttentionActions({
  hasRoom: () => Boolean(useCall.getState().room),
  sendShake: (peerId) => signaling.send({ type: "shake", to: peerId }),
});

export const callAttention = acoesDeAtencao.callAttention;

/**
 * Click on a button on a bot's card: the server checks the room and the button, and the
 * bot program receives `interaction.created`. The error returns
 * `bot:acao:resultado` (notified on screen).
 *
 * @param botId Bot ID (the same as the card, without the prefix `bot:`).
 * @param action Action announced on the button.
 */
export function triggerBotButton(botId: string, action: string): void {
  const room = useCall.getState().room?.code;
  if (!room) return;
  signaling.send({ type: "bot:acao", bot: botId, sala: room, action });
}

/** Changes the own status and tells the server (if the socket is open). */
export function changeStatus(status: PresenceStatus): void {
  useCall.getState().setStatus(status);
  signaling.send({ type: "status", status });
}

/** Resends the stored status after auth/resume; the server starts everyone as available. */
function sendStatus(): void {
  signaling.send({ type: "status", status: useCall.getState().status });
}

// Messages received from the server.
function handleMessage(message: ServerMessage): void {
  const call = useCall.getState();

  switch (message.type) {
    case "session":
      // In server mode, `token` is the access JWT; the opaque token of the seat does not
      // you can overwrite it on reconnection. It stays at `seatToken`.
      signaling.seatToken = message.token ?? null;
      if (useCall.getState().mode !== "servidor")
        signaling.token = message.token ?? null;
      useCall.setState({ myId: message.id });
      return;
    case "auth-config":
      call.setAuthConfig({
        mode: message.modo,
        vpn: message.vpn,
        google: message.google,
        googleClientId: message.googleClientId,
        guests: message.convidados,
        minimumPasswordLength: message.senhaMinima,
      });
      // A refresh saved in another way (server) is not valid locally: without
      // That way, the modal would be hidden waiting for a session that doesn't exist.
      if (message.modo === "local" && signaling.refreshToken) {
        signaling.refreshToken = null;
        forgetRefresh();
        const lembradoAgora = rememberedName();
        if (lembradoAgora) {
          signaling.credentials = { type: "guest", name: lembradoAgora };
          signaling.send(signaling.credentials);
        } else {
          useCall.setState({ enteringAlone: false });
        }
      }
      return;
    case "ice-config":
      iceServers = usableIceServers(message.servers);
      // Published for the script that proves the TURN; in normal use no one reads it.
      if ("__iceConfig" in window)
        (window as unknown as Record<string, unknown>).__iceConfig =
          message.servers;
      return;
    case "rooms":
      call.setRooms(message.rooms);
      return;
    case "authenticated":
      applyProfileLanguage(message.perfil);
      call.setSession(
        call.myId ?? "",
        message.perfil?.displayName ?? message.perfil?.userName ?? message.name,
        message.account,
        message.perfil,
      );
      rejoinRoomSePreciso();
      sendStatus();
      return;
    case "auth":
      signaling.token = message.acesso;
      signaling.refreshToken = message.refresh ?? null;
      // The password is not saved for reconnection: refresh takes over the role.
      signaling.credentials = null;
      renewing = false;
      stopRenewal();
      if (message.refresh && rememberSession)
        saveRefresh(message.refresh, message.refreshExpiraEm);
      else forgetRefresh();
      if (message.expiraEm)
        cancelRenewal = scheduleRenewal(message.expiraEm, renewNow);
      applyProfileLanguage(message.perfil);
      call.setSession(
        call.myId ?? "",
        message.perfil.displayName ?? message.perfil.userName,
        Boolean(message.perfil.id),
        message.perfil,
      );
      rejoinRoomSePreciso();
      sendStatus();
      return;
    case "sessao-expirada":
      endSession(
        i18n.t(
          message.motivo === "reuso"
            ? "runtime.sessionEndedSecurity"
            : "runtime.sessionExpired",
        ),
      );
      return;
    case "deslogado":
      endSession(null);
      return;
    case "conta:perfil":
      applyProfileLanguage(message.perfil);
      call.setProfile(message.perfil);
      return;
    case "google:desafio":
      // The nonce is generated by the client and saved by the server; the echo alone
      // confirms that it has been accepted.
      return;
    case "auth-error":
      signaling.credentials = null;
      call.setAuthenticationError(translateServerMessage(message.message));
      return;
    case "room-created": {
      if (message.protegida && pendingPasswordForCreation) {
        roomPasswords.set(message.code.toUpperCase(), pendingPasswordForCreation);
        pendingPasswordForCreation = null;
      }
      const name = message.name ?? message.code;
      const detalhe = [
        message.protegida ? i18n.t("runtime.roomDetailPassword") : "",
        message.temporaria ? i18n.t("runtime.roomDetailTemporary") : "",
      ].join("");
      notify(
        i18n.t(
          message.tipo === "texto"
            ? "runtime.textRoomCreated"
            : "runtime.roomCreated",
          { nome: name, detalhe },
        ),
      );
      return;
    }
    case "room-joined": {
      // Changing rooms dismantles the previous one: old peers remained on the grid and the
      // connections leaked.
      // A server-forced move bypasses `joinRoom`: drop the old tunnel too.
      const vpnAoEntrarNaSala = useVpn.getState();
      if (vpnAoEntrarNaSala.code && vpnAoEntrarNaSala.code !== message.room.code)
        useVpn.getState().clear();
      teardownPeers();
      call.setRoom(message.room);
      void keepNativeCall(true);
      call.closePasswordPrompt();
      signaling.roomToResume = message.room.code;
      const anteriores = new Map(call.participants.map((item) => [item.id, item]));
      call.syncParticipants(
        message.peers.map((peer) => participantOf(peer, anteriores.get(peer.id))),
      );
      // The room state carries the relay room name. If the server key changed
      // while this client was away, the store drops the stale tunnel and asks
      // for new credentials; otherwise it is only a capacity/count refresh.
      if (message.room.vpn)
        useVpn.getState().updateState({
          ...message.room.vpn,
          code: message.room.code,
        });
      // The agent may still be connected from before a reload: the server's
      // fresh member starts disconnected, so report the tunnel again.
      const vpnAoEntrar = useVpn.getState();
      if (
        message.room.vpn?.ativo &&
        vpnAoEntrar.code === message.room.code &&
        vpnAoEntrar.phase === "connected"
      )
        reportNetworkConnection(
          message.room.code,
          true,
          vpnAoEntrar.ownIp ?? undefined,
        );
      for (const peer of message.peers) {
        peers.ensure(peer.id, true);
        applyVolumesOf(peer.id);
      }
      announcePresence();
      updateStreams();
      // The capture was closed when leaving the previous call: it reopens if the person
      // is unmuted, instead of leaving it "unmuted" and without audio.
      void acoesDeAudio.applyMicrophoneInRoom();
      playSound(message.movido ? "moved" : "joined");
      return;
    }
    case "retomado": {
      // We returned to the same wave: the media connections remained standing.
      void keepNativeCall(true);
      signaling.seatToken = message.token ?? null;
      if (call.mode !== "servidor") signaling.token = message.token ?? null;
      useCall.setState({ myId: message.id });
      call.setSession(
        message.id,
        message.name,
        message.account,
        message.perfil,
      );
      call.setRoom(message.room);
      signaling.roomToResume = message.room.code;
      const anteriores = new Map(call.participants.map((item) => [item.id, item]));
      call.syncParticipants(
        message.peers.map((peer) => participantOf(peer, anteriores.get(peer.id))),
      );
      if (message.room.vpn)
        useVpn.getState().updateState({
          ...message.room.vpn,
          code: message.room.code,
        });
      const vpnAoRetomar = useVpn.getState();
      if (
        message.room.vpn?.ativo &&
        vpnAoRetomar.code === message.room.code &&
        vpnAoRetomar.phase === "connected"
      )
        reportNetworkConnection(
          message.room.code,
          true,
          vpnAoRetomar.ownIp ?? undefined,
        );
      // The JWT may have won during the fall; the place is already guaranteed, so
      // renewing now only updates the token for routes HTTP.
      if (call.mode === "servidor") renewNow();
      sendStatus();
      notify(i18n.t("runtime.connectionRestored"));
      return;
    }
    case "retomada-falhou":
      signaling.seatToken = null;
      teardownPeers();
      if (call.mode === "servidor") {
        // The account is already authenticated on the channel; only the seat has expired. After the
        // auth (renew/authenticate), the room is re-entered by the handler of `auth`.
        roomToReenter = signaling.roomToResume;
        if (signaling.refreshToken)
          signaling.send({
            type: "renovar",
            refresh: signaling.refreshToken,
          });
        else if (signaling.token)
          signaling.send({ type: "autenticar", token: signaling.token });
        return;
      }
      signaling.token = null;
      if (signaling.credentials) signaling.send(signaling.credentials);
      if (signaling.roomToResume)
        signaling.send({
          type: "join-room",
          code: signaling.roomToResume,
          // Room with password: without it, the server would refuse access.
          password: roomPasswords.get(signaling.roomToResume),
        });
      return;
    case "peer-joined": {
      const anterior = call.participants.find((p) => p.id === message.peer.id);
      call.syncParticipants([
        ...call.participants.filter((p) => p.id !== message.peer.id),
        participantOf(message.peer, anterior),
      ]);
      applyVolumesOf(message.peer.id);
      playSound("joined");
      return;
    }
    case "bot:acao:resultado":
      // The card already disables the button while waiting; here's just what went wrong
      // needs a voice (bot down, action it no longer has…).
      if (!message.ok && message.erro)
        notify(translateServerMessage(message.erro));
      return;
    case "peer-updated": {
      const anterior = call.participants.find((p) => p.id === message.peer.id);
      call.updateParticipant(
        message.peer.id,
        participantOf(message.peer, anterior),
      );
      if (message.peer.screenSharing && anterior && !anterior.sharing)
        playSound("screen");
      if (message.peer.camera)
        syncCamera(message.peer.id);
      else useCamera.getState().forgetRemote(message.peer.id);
      applyVolumesOf(message.peer.id);
      updateStreams();
      return;
    }
    case "moderacao:estado": {
      const eraMudoServidor = call.serverMuted;
      const eraSurdoServidor = call.serverDeafened;
      call.setServerModeration({
        muted: message.mudo,
        deafened: message.surdo,
      });
      const audio = useAudio.getState();
      // When the moderator removes the punishment, the local state that was forced
      // comes back too. The user can still mute/deafen by themselves afterwards.
      if (!message.surdo && eraSurdoServidor && audio.deafened) {
        void acoesDeAudio.toggleDeafened();
      } else if (!message.mudo && eraMudoServidor && audio.muted) {
        void acoesDeAudio.toggleMicrophone();
      }
      if (message.mudo && !audio.muted) {
        acoesDeAudio.stopMicrophone();
        audio.setMuted(true);
        void peers.updateTracks();
        announcePresence();
        notify(i18n.t("runtime.serverMuted"));
      }
      if (message.surdo && !audio.deafened) {
        audio.setDeafened(true, audio.muted);
        setMasterVolume(audio.masterVolume, true);
        announcePresence();
        notify(i18n.t("runtime.serverDeafened"));
      }
      return;
    }
    case "moderacao:resultado": {
      if (!message.ok) {
        notify(translateServerMessage(message.erro ?? ""));
        return;
      }
      const nome = message.alvo ?? "";
      if (message.acao === "banir")
        notify(
          i18n.t("runtime.userBanned", {
            nome,
            count: message.removidas ?? 0,
          }),
        );
      else if (message.acao === "mutar")
        notify(
          i18n.t(
            message.valor ? "runtime.userMuted" : "runtime.userUnmuted",
            { nome },
          ),
        );
      else
        notify(
          i18n.t(
            message.valor ? "runtime.userDeafened" : "runtime.userUndeafened",
            { nome },
          ),
        );
      return;
    }
    case "membro-movido":
      notify(
        i18n.t("runtime.memberMoved", {
          nome: message.nome,
          sala: message.sala,
        }),
      );
      return;
    case "peer-left":
      peers.remove(message.id);
      removeAudioForParticipant(message.id);
      useCamera.getState().forgetRemote(message.id);
      call.removeParticipant(message.id);
      updateStreams();
      playSound("left");
      return;
    case "shake": {
      const call = useCall.getState();
      if (useAudio.getState().receiveShake) {
        const autor = call.participants.find(
          (pessoa) => pessoa.id === message.from,
        );
        useNotifications.getState().add({
          type: "attention",
          title:
            autor?.name ??
            i18n.t("notifications.someoneCalledAttention"),
          body: call.room
            ? i18n.t("notifications.attentionInRoom", {
                sala: call.room.name,
              })
            : i18n.t("notifications.attentionText"),
          room: call.room
            ? { code: call.room.code, name: call.room.name }
            : undefined,
          authorId: message.from,
          authorName: autor?.name,
        });
      }
      acoesDeAtencao.shakeScreen();
      return;
    }
    case "signal":
      void peers.handleSignal(message.from, message.signal);
      return;
    case "sala-aberta":
      // The server checked the access/password and sent the history; here only if
      // opens the central panel (the voice room, if there is one, remains standing).
      call.setTextRoom({
        code: message.code,
        name: message.name,
        description: message.description ?? "",
        icon: message.icon ?? "✎",
        tipo: "texto",
        podeConversar: message.podeConversar,
        gerenciar: message.gerenciar,
      });
      return;
    case "senha-necessaria":
      // A saved password that is no longer useful cannot interfere with
      // next attempts.
      if (message.tentativaErrada) roomPasswords.delete(message.code);
      call.requestRoomPassword(
        message.code,
        message.tentativaErrada,
        message.texto,
      );
      return;
    case "sala:rede:credenciais": {
      const senhaDaSala =
        message.secretMode === "room-password"
          ? roomPasswords.get(message.code)
          : undefined;
      useVpn.getState().receiveCredentials(message, senhaDaSala);
      return;
    }
    case "sala:rede:estado":
      useVpn.getState().updateState(message);
      // Keeps the VPN button next to the room name (and the sidebar badge)
      // counting in real time as people join or leave the tunnel.
      call.updateRoomNetwork(message.code, {
        ativo: message.ativo,
        capacidade: message.capacidade,
        provider: message.provider,
        networkId: message.networkId,
        conectados: message.conectados,
      });
      return;
    case "sala:erro":
      // Text-room and virtual-LAN errors are shown as a notice; the
      // permissions screen handles its own errors in its store.
      if (message.texto) notify(translateServerMessage(message.message));
      if (message.rede) {
        const texto = translateServerMessage(message.message);
        // The server refused (full, no permission): do not keep a tunnel it is
        // not counting. The button stays in the error state for a retry.
        useVpn.getState().clear();
        useVpn.setState({ phase: "error", error: texto });
        notify(texto);
      }
      return;
    case "acesso-negado":
      // The room exists, but the exception of @all/role/account does not allow entry.
      call.closePasswordPrompt();
      notify(translateServerMessage(message.message));
      return;
    case "acesso-removido":
      // Permission was taken with the person inside: leave the call. The App
      // closes the chat alone when `sala` becomes null.
      useVpn.getState().clear();
      teardownPeers();
      signaling.roomToResume = null;
      useCall.getState().setRoom(null);
      void cameraActions.stopCamera();
      notify(translateServerMessage(message.message));
      return;
    case "sala-apagada":
      // Same output as "access removed", with its own reason.
      useVpn.getState().clear();
      teardownPeers();
      signaling.roomToResume = null;
      useCall.getState().setRoom(null);
      void cameraActions.stopCamera();
      notify(translateServerMessage(message.message));
      return;
    case "error":
      notify(translateServerMessage(message.message));
      return;
    case "ping":
      return;
  }
}

// Cleaning connections.
function teardownPeers(): void {
  for (const peer of peers.list()) removeAudioForParticipant(peer.id);
  peers.removeAll();
  useCamera.getState().clearRemoteStreams();
  useCall.getState().syncParticipants([]);
  updateStreams();
}

// Connection and identity actions.
export function start(showNotice: NoticeHandler): void {
  notify = showNotice;
  // The saved output is valid from the first sound; the context doesn't even exist yet.
  void setOutput(useAudio.getState().outputId);
  signaling.onMessage(handleMessage);
  signaling.onStateChange(
    ({ connected, reconnecting, gaveUp, incompatible }) => {
      const call = useCall.getState();
      // Without a server, entry alone will not happen: the modal needs
      // appears — this is where the address is changed.
      if (incompatible || gaveUp)
        useCall.setState({ enteringAlone: false });
      if (incompatible) {
        teardownPeers();
        call.setIncompatibility(incompatible);
        call.setConnection("sem-conexao");
        return;
      }
      if (gaveUp) {
        teardownPeers();
        call.setConnection("sem-conexao");
        return;
      }
      call.setConnection(
        connected ? "conectado" : reconnecting ? "reconectando" : "conectando",
      );
    },
  );
  signaling.onLatency((ms) => useCall.getState().setLatency(ms));
  // Returning from the background should be silent: reconnect immediately and
  // go through "connecting" instead of showing the loss screen for a socket
  // that only slept with the app.
  let escondidoEm: number | null = null;
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        escondidoEm = Date.now();
        return;
      }
      const escondeu = escondidoEm === null ? 0 : Date.now() - escondidoEm;
      escondidoEm = null;
      if (!useCall.getState().authenticated) return;
      if (signaling.state.incompatible) return;
      // A quick glance at another app should not tear down a healthy socket.
      if (escondeu < 1500 && signaling.state.connected) return;
      signaling.resumeSilently();
    });
  }
  prepareAudio();
  // Anyone who has already entered with a temporary name enters alone: ​​the credentials will
  // on first contact, and the input modal waits instead of blinking.
  // In server mode, the remembered session (refresh) has priority.
  const sessaoSalva = readRefresh();
  const lembrado = rememberedName();
  if (sessaoSalva) {
    signaling.refreshToken = sessaoSalva.refresh;
    useCall.setState({ enteringAlone: true });
  } else if (lembrado) {
    signaling.credentials = { type: "guest", name: lembrado };
    useCall.setState({ enteringAlone: true });
  }
  signaling.connect();
  document.addEventListener("pointerdown", releasePlayback, {
    passive: true,
  });
  document.addEventListener("keydown", releasePlayback, { passive: true });
}

export function enterAsGuest(name: string): void {
  rememberName(name);
  // Entering as a guest means choosing not to use the remembered account.
  signaling.refreshToken = null;
  forgetRefresh();
  signaling.credentials = { type: "guest", name: name };
  signaling.send(signaling.credentials);
}

export function signIn(
  tipo: "login" | "register",
  username: string,
  password: string,
  lembrar = true,
): void {
  // With account, the temporary name is no longer valid: otherwise the next opening
  // I would enter alone as a guest.
  forgetName();
  rememberSession = lembrar;
  if (!lembrar) {
    forgetRefresh();
    signaling.refreshToken = null;
  }
  // The password remains only until the response; then the person who reconnects is the refresher.
  signaling.credentials = { type: tipo, username, password };
  signaling.send({ type: tipo, username, password });
}

/**
 * Google Login: the ID token came from GIS and the nonce has already been registered.
 */
export function signInWithGoogle(
  credencial: string,
  desafio: string,
  lembrar = true,
): void {
  forgetName();
  rememberSession = lembrar;
  if (!lembrar) {
    forgetRefresh();
    signaling.refreshToken = null;
  }
  signaling.credentials = null;
  signaling.send({ type: "login:google", credencial, desafio });
}

/**
 * Registers the nonce before opening the Google picker (single use, 5 min).
 */
export function requestGoogleChallenge(nonce: string): void {
  signaling.send({ type: "google:desafio", nonce });
}

export function signOut(): void {
  signaling.send({ type: "logout" });
  forgetName();
  endSession(null);
}

// Room actions.
/**
 * Room passwords used in this session, to re-enter without asking again —
 * when returning from a fall, for example. They remain only in memory: a password does not
 * survives when closing the application.
 */
const roomPasswords = new Map<string, string>();
let pendingPasswordForCreation: string | null = null;

export function joinRoom(codigo: string, password?: string): void {
  if (useCall.getState().room?.code && useCall.getState().room?.code !== codigo)
    useVpn.getState().clear();
  if (useCall.getState().textRoom)
    useCall.getState().setTextRoom(null);
  if (useCall.getState().room?.code === codigo) return;
  const guardada = password ?? roomPasswords.get(codigo);
  if (password) roomPasswords.set(codigo, password);
  signaling.send({ type: "join-room", code: codigo, password: guardada });
}

export interface CreateRoomOptions {
  /**
   * Code for invitations; blank, leave the name.
   */
  codigo?: string;
  nome?: string;
  /**
   * "text" switches the call to chat in the center of the screen.
   */
  tipo?: "voz" | "texto";
  senha?: string;
  /**
   * Disappear when the last person leaves.
   */
  temporaria?: boolean;
  /**
   * Virtual LAN (Nuuvia). The room becomes limited to `capacidade` people
   * while it is active.
   */
  vpn?: { ativo: boolean; capacidade: number };
}

export function createRoom({
  codigo,
  nome: name,
  tipo = "voz",
  senha: password,
  temporaria = false,
  vpn,
}: CreateRoomOptions = {}): void {
  const codigoLimpo = codigo?.trim();
  if (password) {
    pendingPasswordForCreation = password;
    if (codigoLimpo) roomPasswords.set(codigoLimpo.toUpperCase(), password);
  }
  signaling.send({
    type: "create-room",
    code: codigoLimpo || undefined,
    name: name?.trim() || undefined,
    kind: tipo === "texto" ? "texto" : "voz",
    password: password,
    temporary: Boolean(temporaria),
    ...(vpn?.ativo
      ? { vpn: { ativo: true, capacidade: vpn.capacidade } }
      : {}),
  });
}

/** Enable/disable the room's virtual LAN and change its capacity. */
export function setRoomNetwork(
  codigo: string,
  dados: { ativo: boolean; capacidade: number },
): void {
  signaling.send({
    type: "sala:rede:definir",
    code: codigo.toUpperCase(),
    ativo: Boolean(dados.ativo),
    capacidade: dados.capacidade,
  });
}

/** Ask for credentials after the consent/install flow is ready. */
export function joinRoomNetwork(codigo: string): void {
  signaling.send({ type: "sala:rede:entrar", code: codigo.toUpperCase() });
}

/** Tell the server whether this client actually connected to the tunnel. */
export function reportNetworkConnection(
  codigo: string,
  conectado: boolean,
  ip?: string,
): void {
  signaling.send({
    type: "sala:rede:conexao",
    code: codigo.toUpperCase(),
    conectado: Boolean(conectado),
    ...(ip ? { ip } : {}),
  });
}

/**
 * Forget the saved password when it turns out to be wrong.
 */
export function forgetRoomPassword(codigo: string): void {
  roomPasswords.delete(codigo);
}

/** Moderation: move a participant to another voice room. */
export function moveMember(peerId: string, codigo: string): void {
  signaling.send({
    type: "mover-membro",
    para: peerId,
    sala: codigo.toUpperCase(),
  });
}

/** Moderation menu: ban by IP, server mute and server deafen. */
export function moderateUser(
  acao: "banir" | "mutar" | "ensurdecer",
  alvo: { id?: string; contaId?: string; nome?: string; tag?: string },
  valor?: boolean,
  motivo?: string,
  alvoTipo?: "ip" | "tag",
): void {
  signaling.send({
    type: "moderacao:usuario",
    acao,
    alvo,
    ...(alvoTipo ? { alvoTipo } : {}),
    ...(valor === undefined ? {} : { valor }),
    ...(motivo ? { motivo } : {}),
  });
}

export function leaveRoom(): void {
  useVpn.getState().clear();
  playSound("left");
  signaling.send({ type: "leave-room" });
  teardownPeers();
  useCall.getState().setRoom(null);
  signaling.roomToResume = null;
  void keepNativeCall(false);
  if (useStreaming.getState().sharing) void stopStreaming();
  stopMicrophone();
  void cameraActions.stopCamera();
  announcePresence();
}

// Audio and microphone actions.
export const setMicrophoneCapture = acoesDeAudio.setMicrophoneCapture;
export const toggleMicrophone = acoesDeAudio.toggleMicrophone;
const stopMicrophone = acoesDeAudio.stopMicrophone;
export const toggleDeafened = acoesDeAudio.toggleDeafened;
export const toggleDeafenedOnly = acoesDeAudio.toggleDeafenedOnly;
export const adjustMasterVolume = acoesDeAudio.adjustMasterVolume;
export const adjustParticipantVolume =
  acoesDeAudio.adjustParticipantVolume;
export const adjustMicrophoneGain = acoesDeAudio.adjustMicrophoneGain;
export const adjustSensitivity = acoesDeAudio.adjustSensitivity;
export const changeMicrophonePreferences =
  acoesDeAudio.changeMicrophonePreferences;
export const changeMicrophone = acoesDeAudio.changeMicrophone;
export const changeOutput = acoesDeAudio.changeOutput;
export const changeSuppressionMode = acoesDeAudio.changeSuppressionMode;
export const microphoneLevel = acoesDeAudio.microphoneLevel;

// Screen sharing and system audio.
export const openScreenSelector = acoesDeTransmissao.openScreenSelector;
export const startStreaming = acoesDeTransmissao.startStreaming;
export const stopStreaming = acoesDeTransmissao.stopStreaming;

export const protectionState = acoesDeTransmissao.protectionState;
export const streamOf = acoesDeTransmissao.streamOf;
export const hasStreamSound = acoesDeTransmissao.hasStreamSound;

/**
 * Audio numbers as it actually is: this is what answers "why is it
 * sounding metallic?" Different rate between context and capture means
 * resampling; one channel only in shared sound means mono.
 */
export function audioDiagnostics() {
  const context = contextData();
  const mic = microphoneState.raw?.getAudioTracks()[0]?.getSettings();
  const system = streamingState.rawSound ?? streamingState.sound;
  const sound = system?.getAudioTracks()[0]?.getSettings();
  return {
    context,
    microphone: mic
      ? { sampleRate: mic.sampleRate ?? null, channels: mic.channelCount ?? null }
      : null,
    stream: sound
      ? { sampleRate: sound.sampleRate ?? null, channels: sound.channelCount ?? null }
      : null,
  };
}

/**
 * Sets the volume saved before creating the audio context.
 */
export function prepareAudio(): void {
  setMasterVolume(useAudio.getState().masterVolume, useAudio.getState().deafened);
}

/**
 * Publishes a synthetic sound as if it were the system sound.
 *
 * It exists for end-to-end routes: in the browser path there is no
 * screenshot, and without sound from the transmission the other side would have no channel
 * for the volume controls and the stage to exercise. It is never called by the app.
 */
export async function publishStreamSoundForTest(
  stream: MediaStream | null,
): Promise<void> {
  streamingState.sound = stream;
  streamingState.rawSound = stream;
  // The sound is generated inside: nothing from the app enters it, so there is no feedback
  // to remove and the capture can be treated as "deletion at source".
  streamingState.captureExcludesSelf = true;
  useStreaming.getState().setSharing(Boolean(stream));
  await peers.updateTracks();
  announcePresence();
  updateStreams();
}

export { DEFAULTS };

/**
 * Inspection surface for end-to-end routes. Stay out of
 *  normal path: the caller is just src/testing/exposure.ts.
 */
/**
 * The channel with the server, for modules that talk to it alone (the chat).
 */
export const signalingChannel = (): SignalingClient => signaling;

/**
 * Retry now, skipping the reconnect backoff. Used by the server recovery screen.
 */
export function reconnectNow(): void {
  signaling.reconnectNow();
}

export const internals = () => ({
  peers,
  signaling,
  rawMicrophone: microphoneState.raw,
  processedMicrophone: microphoneState.processed,
  screenStream: streamingState.screenStream,
  streamSound: streamingState.sound,
  rawStreamSound: streamingState.rawSound,
  captureExcludesSelf: streamingState.captureExcludesSelf,
});

/**
 * What I'm broadcasting right now, for the local preview.
 */
export const myScreenStream = acoesDeTransmissao.myScreenStream;
