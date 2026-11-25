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
import { createAudioActions, estadoDoMicrofone } from "./audio";
import { createStreamingActions, estadoDaTransmissao } from "./streaming";
import { createCameraActions, cameraState } from "./camera";
import { manterChamadaNativa } from "@/lib/native/background";
import { playNotice } from "../audio/notices";
import {
  applyVolume,
  connectRemoteAudio,
  contextData,
  definirSaida,
  setMasterVolume,
  releasePlayback,
  removeParticipant as removerAudioDoParticipante,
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
import { ClienteDeSinalizacao } from "../signaling/client";
import { PeerManager } from "../webrtc/peers";
import { usableIceServers } from "../webrtc/ice";
import { whoToShowOnStage } from "../webrtc/stage";

export { deveIgnorarSomProprio } from "./streaming";

type Aviso = (mensagem: string) => void;

const sinalizacao = new ClienteDeSinalizacao();
let iceServers: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302"] },
  { urls: ["stun:stun.cloudflare.com:3478"] },
];

let avisar: Aviso = () => {};

// JWT renewal in server mode. Access lasts 15 minutes; we renewed 80% of the
// Deadline for fall never appears in the middle of an action.
let cancelarRenovacao: (() => void) | null = null;
let renovando = false;
let lembrarSessao = true;
/**
 * Room that needs to be re-entered after re-authenticating in server mode.
 */
let salaParaReentrar: string | null = null;

function pararRenovacao(): void {
  cancelarRenovacao?.();
  cancelarRenovacao = null;
}

function renovarAgora(): void {
  const refresh = sinalizacao.refreshToken;
  if (!refresh || renovando) return;
  renovando = true;
  sinalizacao.enviar({ type: "renovar", refresh });
}

/**
 * Apply the language that came in the profile. The choice of account beats the choice of
 * device; the localStorage is updated for the next load already
 * open in the right language, even before the server responds.
 */
function applyProfileLanguage(
  perfil: { idioma?: string | null } | null | undefined,
): void {
  // `?lang=` is a debugging/testing override and wins over the account choice.
  if (forcedLanguageFromUrl()) return;
  const language = normalizeLanguage(perfil?.idioma);
  if (!language) return;
  localStorage.setItem(STORAGE.language, language);
  if (normalizeLanguage(i18n.resolvedLanguage) !== language)
    void i18n.changeLanguage(language);
}

function terminarSessao(motivo: string | null): void {
  pararRenovacao();
  renovando = false;
  sinalizacao.token = null;
  sinalizacao.seatToken = null;
  sinalizacao.refreshToken = null;
  sinalizacao.credenciais = null;
  sinalizacao.salaParaRetomar = null;
  salaParaReentrar = null;
  forgetRefresh();
  // Without a session there is no room: loosen the media connections and the microphone.
  desmontarPares();
  pararMicrofone();
  void manterChamadaNativa(false);
  void cameraActions.stopCamera();
  if (useStreaming.getState().compartilhando) void stopStreaming();
  const call = useCall.getState();
  call.limparSessao();
  // Who sees a channel (and its bot commands) and who organizes the
  // groups change with the account.
  usePeople.getState().limpar();
  useCommands.getState().limpar();
  useGroups.getState().esquecer();
  if (motivo) call.definirSessaoExpirada(motivo);
}

function reentrarNaSalaSePreciso(): void {
  if (!salaParaReentrar) return;
  const codigo = salaParaReentrar;
  salaParaReentrar = null;
  sinalizacao.enviar({
    type: "join-room",
    code: codigo,
    password: senhasDasSalas.get(codigo),
  });
}

function syncCamera(peerId: string): void {
  const fluxo = pares.obter(peerId)?.fluxoCamera ?? null;
  const tem = Boolean(
    fluxo?.getVideoTracks().some((track) => track.readyState !== "ended"),
  );
  useCamera.getState().setRemote(peerId, tem ? fluxo : null);
}

const pares = new PeerManager({
  // Bot does not receive media: the list of participants (the `bot`
  // chega junto do par em `room-joined`/`peer-joined`).
  ehBot: (peerId) =>
    Boolean(useCall.getState().participantes.find((p) => p.id === peerId)?.bot),
  temCameraRemota: (peerId) =>
    Boolean(
      useCall.getState().participantes.find((p) => p.id === peerId)?.camera,
    ),
  iceServers: () => iceServers,
  qualidade: () => useStreaming.getState().qualidade,
  cameraQuality: () => useCamera.getState().quality,
  meuId: () => useCall.getState().meuId,
  tracksLocais: () => ({
    microfone: estadoDoMicrofone.processado?.getAudioTracks()[0] ?? null,
    somDaTransmissao: estadoDaTransmissao.som?.getAudioTracks()[0] ?? null,
    tela: estadoDaTransmissao.telaStream?.getVideoTracks()[0] ?? null,
    camera: cameraState.stream?.getVideoTracks()[0] ?? null,
  }),
  enviarSinal: (to, sinal) =>
    sinalizacao.enviar({ type: "signal", to: to, signal: sinal }),
  aoReceberAudio: (peerId, track, tipo) => {
    connectRemoteAudio(peerId, track, tipo, () =>
      avisar(i18n.t("runtime.clickToUnlockAudio")),
    );
    aplicarVolumesDe(peerId);
    if (tipo === "stream") atualizarTransmissoes();
  },
  aoMudarVideo: (peerId) => atualizarTransmissoes(),
  aoMudarCamera: (peerId) => syncCamera(peerId),
  aoMudarEstado: (peerId, state) =>
    useCall.getState().alterarParticipante(peerId, { conexao: state }),
  aoFalhar: (peerId) => {
    const name =
      useCall.getState().participantes.find((p) => p.id === peerId)?.nome ??
      i18n.t("runtime.aParticipant");
    avisar(
      i18n.t(
        temTurn() ? "runtime.connectionRetry" : "runtime.connectionNoTurn",
        {
          nome: name,
        },
      ),
    );
  },
});

const acoesDeTransmissao = createStreamingActions({
  avisar: (message) => avisar(message),
  anunciarPresenca,
  som,
  atualizarTracks: () => pares.atualizarTracks(),
  obterPares: () => pares,
});

const acoesDeAudio = createAudioActions({
  avisar: (message) => avisar(message),
  anunciarPresenca,
  som,
  aplicarVolumesDe,
  atualizarTracks: () => pares.atualizarTracks(),
});

const cameraActions = createCameraActions({
  notify: (message) => avisar(message),
  announcePresence: anunciarPresenca,
  updateTracks: () => pares.atualizarTracks(),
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

export const temTurn = (): boolean =>
  iceServers.some((server) =>
    ([] as string[])
      .concat(server.urls ?? [])
      .some((url) => String(url).startsWith("turn")),
  );

// Participants and remote audio.
function participanteDe(
  peer: RemotePeer,
  anterior?: Participant,
): Participant {
  return {
    id: peer.id,
    // A partial `peer-updated` (or a logout race) may arrive without the name. Keep the
    // name we already had instead of renaming the person to "participante".
    nome:
      peer.name?.trim() ||
      anterior?.nome?.trim() ||
      peer.usuario?.trim() ||
      i18n.t("call.stage.participant"),
    conta: peer.account,
    mudo: peer.muted,
    compartilhando: peer.screenSharing,
    surdo: Boolean(peer.deafened),
    camera: Boolean(peer.camera),
    ...(peer.avatar ? { avatar: peer.avatar } : {}),
    ...(peer.avatarMime ? { avatarMime: peer.avatarMime } : {}),
    ...(peer.bot ? { bot: true } : {}),
    ...(peer.botoes?.length ? { botoes: peer.botoes } : {}),
    ...(peer.contaId ? { contaId: peer.contaId } : {}),
    ...(peer.usuario ? { usuario: peer.usuario } : {}),
    ...(peer.cargo ? { cargo: peer.cargo } : {}),
    ...(peer.cargos?.length ? { cargos: peer.cargos } : {}),
    mudoServidor: Boolean(peer.serverMuted),
    surdoServidor: Boolean(peer.serverDeafened),
    vpn: Boolean(peer.vpn),
    vpnIp: peer.vpnIp ?? null,
  };
}

function aplicarVolumesDe(peerId: string): void {
  const call = useCall.getState();
  const audio = useAudio.getState();
  const participante = call.participantes.find((p) => p.id === peerId);
  const name = participante?.nome ?? "";
  const settings = audio.volumesDe(name);
  for (const tipo of ["voice", "stream"] as ChannelType[]) {
    // The server can force "muted" when the room denies speaking; the presence is enough
    // for the voice channel to stay silent even if a client keeps sending audio.
    const semVoz = tipo === "voice" && Boolean(participante?.mudo);
    const volumeKey = tipo === "voice" ? "voz" : "transmissao";
    applyVolume(peerId, tipo, settings.silenciado || semVoz ? 0 : settings[volumeKey]);
  }
}

/**
 * The video board is governed by presence; the track only says if there is an image.
 *  The rule is in webrtc/stage.ts, with the why and the tests.
 */
function atualizarTransmissoes(): void {
  const { participantes } = useCall.getState();
  const noPalco = useStreaming.getState().transmissoes;
  const candidatos = participantes.map((participante) => ({
    id: participante.id,
    compartilhando: participante.compartilhando,
    track: pares
      .obter(participante.id)
      ?.conexao.getReceivers()
      .find((item) => item.track?.kind === "video")?.track,
  }));
  useStreaming
    .getState()
    .definirTransmissoes(whoToShowOnStage(candidatos, noPalco));
}

function anunciarPresenca(): void {
  const { mudo, surdo } = useAudio.getState();
  sinalizacao.enviar({
    type: "presence",
    muted: mudo,
    screenSharing: useStreaming.getState().compartilhando,
    deafened: surdo,
    camera: useCamera.getState().enabled,
  });
}

function som(event: SoundNotice, ligado = false): void {
  const { avisosSonoros } = useAudio.getState();
  void playNotice(event, avisosSonoros, ligado);
}

const acoesDeAtencao = createAttentionActions({
  temSala: () => Boolean(useCall.getState().sala),
  enviarShake: (peerId) => sinalizacao.enviar({ type: "shake", to: peerId }),
});

export const chamarAtencao = acoesDeAtencao.chamarAtencao;

/**
 * Click on a button on a bot's card: the server checks the room and the button, and the
 * bot program receives `interaction.created`. The error returns
 * `bot:acao:resultado` (notified on screen).
 *
 * @param botId Bot ID (the same as the card, without the prefix `bot:`).
 * @param action Action announced on the button.
 */
export function acionarBotao(botId: string, action: string): void {
  const room = useCall.getState().sala?.code;
  if (!room) return;
  sinalizacao.enviar({ type: "bot:acao", bot: botId, sala: room, action });
}

/** Changes the own status and tells the server (if the socket is open). */
export function alterarStatus(status: PresenceStatus): void {
  useCall.getState().definirStatus(status);
  sinalizacao.enviar({ type: "status", status });
}

/** Resends the stored status after auth/resume; the server starts everyone as available. */
function enviarStatus(): void {
  sinalizacao.enviar({ type: "status", status: useCall.getState().status });
}

// Messages received from the server.
function tratar(message: ServerMessage): void {
  const call = useCall.getState();

  switch (message.type) {
    case "session":
      // In server mode, `token` is the access JWT; the opaque token of the seat does not
      // you can overwrite it on reconnection. It stays at `seatToken`.
      sinalizacao.seatToken = message.token ?? null;
      if (useCall.getState().modo !== "servidor")
        sinalizacao.token = message.token ?? null;
      useCall.setState({ meuId: message.id });
      return;
    case "auth-config":
      call.definirConfiguracaoDeAuth({
        modo: message.modo,
        vpn: message.vpn,
        google: message.google,
        googleClientId: message.googleClientId,
        convidados: message.convidados,
        senhaMinima: message.senhaMinima,
      });
      // A refresh saved in another way (server) is not valid locally: without
      // That way, the modal would be hidden waiting for a session that doesn't exist.
      if (message.modo === "local" && sinalizacao.refreshToken) {
        sinalizacao.refreshToken = null;
        forgetRefresh();
        const lembradoAgora = rememberedName();
        if (lembradoAgora) {
          sinalizacao.credenciais = { type: "guest", name: lembradoAgora };
          sinalizacao.enviar(sinalizacao.credenciais);
        } else {
          useCall.setState({ entrandoSozinho: false });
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
      call.definirSalas(message.rooms);
      return;
    case "authenticated":
      applyProfileLanguage(message.perfil);
      call.definirSessao(
        call.meuId ?? "",
        message.perfil?.exibicao ?? message.perfil?.usuario ?? message.name,
        message.account,
        message.perfil,
      );
      reentrarNaSalaSePreciso();
      enviarStatus();
      return;
    case "auth":
      sinalizacao.token = message.acesso;
      sinalizacao.refreshToken = message.refresh ?? null;
      // The password is not saved for reconnection: refresh takes over the role.
      sinalizacao.credenciais = null;
      renovando = false;
      pararRenovacao();
      if (message.refresh && lembrarSessao)
        saveRefresh(message.refresh, message.refreshExpiraEm);
      else forgetRefresh();
      if (message.expiraEm)
        cancelarRenovacao = scheduleRenewal(message.expiraEm, renovarAgora);
      applyProfileLanguage(message.perfil);
      call.definirSessao(
        call.meuId ?? "",
        message.perfil.exibicao ?? message.perfil.usuario,
        Boolean(message.perfil.id),
        message.perfil,
      );
      reentrarNaSalaSePreciso();
      enviarStatus();
      return;
    case "sessao-expirada":
      terminarSessao(
        i18n.t(
          message.motivo === "reuso"
            ? "runtime.sessionEndedSecurity"
            : "runtime.sessionExpired",
        ),
      );
      return;
    case "deslogado":
      terminarSessao(null);
      return;
    case "conta:perfil":
      applyProfileLanguage(message.perfil);
      call.definirPerfil(message.perfil);
      return;
    case "google:desafio":
      // The nonce is generated by the client and saved by the server; the echo alone
      // confirms that it has been accepted.
      return;
    case "auth-error":
      sinalizacao.credenciais = null;
      call.definirErroDeAutenticacao(translateServerMessage(message.message));
      return;
    case "room-created": {
      if (message.protegida && senhaPendenteDaCriacao) {
        senhasDasSalas.set(message.code.toUpperCase(), senhaPendenteDaCriacao);
        senhaPendenteDaCriacao = null;
      }
      const name = message.name ?? message.code;
      const detalhe = [
        message.protegida ? i18n.t("runtime.roomDetailPassword") : "",
        message.temporaria ? i18n.t("runtime.roomDetailTemporary") : "",
      ].join("");
      avisar(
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
      // A server-forced move bypasses `entrarNaSala`: drop the old tunnel too.
      const vpnAoEntrarNaSala = useVpn.getState();
      if (vpnAoEntrarNaSala.code && vpnAoEntrarNaSala.code !== message.room.code)
        useVpn.getState().limpar();
      desmontarPares();
      call.definirSala(message.room);
      void manterChamadaNativa(true);
      call.fecharPedidoDeSenha();
      sinalizacao.salaParaRetomar = message.room.code;
      const anteriores = new Map(call.participantes.map((item) => [item.id, item]));
      call.sincronizarParticipantes(
        message.peers.map((peer) => participanteDe(peer, anteriores.get(peer.id))),
      );
      // The room state carries the relay room name. If the server key changed
      // while this client was away, the store drops the stale tunnel and asks
      // for new credentials; otherwise it is only a capacity/count refresh.
      if (message.room.vpn)
        useVpn.getState().atualizarEstado({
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
        reportarConexaoDaRede(
          message.room.code,
          true,
          vpnAoEntrar.ownIp ?? undefined,
        );
      for (const peer of message.peers) {
        pares.garantir(peer.id, true);
        aplicarVolumesDe(peer.id);
      }
      anunciarPresenca();
      atualizarTransmissoes();
      // The capture was closed when leaving the previous call: it reopens if the person
      // is unmuted, instead of leaving it "unmuted" and without audio.
      void acoesDeAudio.aplicarMicrofoneNaSala();
      som(message.movido ? "moved" : "joined");
      return;
    }
    case "retomado": {
      // We returned to the same wave: the media connections remained standing.
      void manterChamadaNativa(true);
      sinalizacao.seatToken = message.token ?? null;
      if (call.modo !== "servidor") sinalizacao.token = message.token ?? null;
      useCall.setState({ meuId: message.id });
      call.definirSessao(
        message.id,
        message.name,
        message.account,
        message.perfil,
      );
      call.definirSala(message.room);
      sinalizacao.salaParaRetomar = message.room.code;
      const anteriores = new Map(call.participantes.map((item) => [item.id, item]));
      call.sincronizarParticipantes(
        message.peers.map((peer) => participanteDe(peer, anteriores.get(peer.id))),
      );
      if (message.room.vpn)
        useVpn.getState().atualizarEstado({
          ...message.room.vpn,
          code: message.room.code,
        });
      const vpnAoRetomar = useVpn.getState();
      if (
        message.room.vpn?.ativo &&
        vpnAoRetomar.code === message.room.code &&
        vpnAoRetomar.phase === "connected"
      )
        reportarConexaoDaRede(
          message.room.code,
          true,
          vpnAoRetomar.ownIp ?? undefined,
        );
      // The JWT may have won during the fall; the place is already guaranteed, so
      // renewing now only updates the token for routes HTTP.
      if (call.modo === "servidor") renovarAgora();
      enviarStatus();
      avisar(i18n.t("runtime.connectionRestored"));
      return;
    }
    case "retomada-falhou":
      sinalizacao.seatToken = null;
      desmontarPares();
      if (call.modo === "servidor") {
        // The account is already authenticated on the channel; only the seat has expired. After the
        // auth (renew/authenticate), the room is re-entered by the handler of `auth`.
        salaParaReentrar = sinalizacao.salaParaRetomar;
        if (sinalizacao.refreshToken)
          sinalizacao.enviar({
            type: "renovar",
            refresh: sinalizacao.refreshToken,
          });
        else if (sinalizacao.token)
          sinalizacao.enviar({ type: "autenticar", token: sinalizacao.token });
        return;
      }
      sinalizacao.token = null;
      if (sinalizacao.credenciais) sinalizacao.enviar(sinalizacao.credenciais);
      if (sinalizacao.salaParaRetomar)
        sinalizacao.enviar({
          type: "join-room",
          code: sinalizacao.salaParaRetomar,
          // Room with password: without it, the server would refuse access.
          password: senhasDasSalas.get(sinalizacao.salaParaRetomar),
        });
      return;
    case "peer-joined": {
      const anterior = call.participantes.find((p) => p.id === message.peer.id);
      call.sincronizarParticipantes([
        ...call.participantes.filter((p) => p.id !== message.peer.id),
        participanteDe(message.peer, anterior),
      ]);
      aplicarVolumesDe(message.peer.id);
      som("joined");
      return;
    }
    case "bot:acao:resultado":
      // The card already disables the button while waiting; here's just what went wrong
      // needs a voice (bot down, action it no longer has…).
      if (!message.ok && message.erro)
        avisar(translateServerMessage(message.erro));
      return;
    case "peer-updated": {
      const anterior = call.participantes.find((p) => p.id === message.peer.id);
      call.alterarParticipante(
        message.peer.id,
        participanteDe(message.peer, anterior),
      );
      if (message.peer.screenSharing && anterior && !anterior.compartilhando)
        som("screen");
      if (message.peer.camera)
        syncCamera(message.peer.id);
      else useCamera.getState().forgetRemote(message.peer.id);
      aplicarVolumesDe(message.peer.id);
      atualizarTransmissoes();
      return;
    }
    case "moderacao:estado": {
      const eraMudoServidor = call.mudoServidor;
      const eraSurdoServidor = call.surdoServidor;
      call.definirModeracaoServidor({
        mudo: message.mudo,
        surdo: message.surdo,
      });
      const audio = useAudio.getState();
      // When the moderator removes the punishment, the local state that was forced
      // comes back too. The user can still mute/deafen by themselves afterwards.
      if (!message.surdo && eraSurdoServidor && audio.surdo) {
        void acoesDeAudio.alternarSurdez();
      } else if (!message.mudo && eraMudoServidor && audio.mudo) {
        void acoesDeAudio.alternarMicrofone();
      }
      if (message.mudo && !audio.mudo) {
        acoesDeAudio.pararMicrofone();
        audio.definirMudo(true);
        void pares.atualizarTracks();
        anunciarPresenca();
        avisar(i18n.t("runtime.serverMuted"));
      }
      if (message.surdo && !audio.surdo) {
        audio.definirSurdo(true, audio.mudo);
        setMasterVolume(audio.volumeGeral, true);
        anunciarPresenca();
        avisar(i18n.t("runtime.serverDeafened"));
      }
      return;
    }
    case "moderacao:resultado": {
      if (!message.ok) {
        avisar(translateServerMessage(message.erro ?? ""));
        return;
      }
      const nome = message.alvo ?? "";
      if (message.acao === "banir")
        avisar(
          i18n.t("runtime.userBanned", {
            nome,
            count: message.removidas ?? 0,
          }),
        );
      else if (message.acao === "mutar")
        avisar(
          i18n.t(
            message.valor ? "runtime.userMuted" : "runtime.userUnmuted",
            { nome },
          ),
        );
      else
        avisar(
          i18n.t(
            message.valor ? "runtime.userDeafened" : "runtime.userUndeafened",
            { nome },
          ),
        );
      return;
    }
    case "membro-movido":
      avisar(
        i18n.t("runtime.memberMoved", {
          nome: message.nome,
          sala: message.sala,
        }),
      );
      return;
    case "peer-left":
      pares.remover(message.id);
      removerAudioDoParticipante(message.id);
      useCamera.getState().forgetRemote(message.id);
      call.removeParticipant(message.id);
      atualizarTransmissoes();
      som("left");
      return;
    case "shake": {
      const call = useCall.getState();
      if (useAudio.getState().receberShake) {
        const autor = call.participantes.find(
          (pessoa) => pessoa.id === message.from,
        );
        useNotifications.getState().adicionar({
          tipo: "atencao",
          titulo:
            autor?.nome ??
            i18n.t("notifications.someoneCalledAttention"),
          texto: call.sala
            ? i18n.t("notifications.attentionInRoom", {
                sala: call.sala.name,
              })
            : i18n.t("notifications.attentionText"),
          sala: call.sala
            ? { code: call.sala.code, name: call.sala.name }
            : undefined,
          autorId: message.from,
          autorNome: autor?.nome,
        });
      }
      acoesDeAtencao.tremerATela();
      return;
    }
    case "signal":
      void pares.tratarSinal(message.from, message.signal);
      return;
    case "sala-aberta":
      // The server checked the access/password and sent the history; here only if
      // opens the central panel (the voice room, if there is one, remains standing).
      call.definirSalaDeTexto({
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
      if (message.tentativaErrada) senhasDasSalas.delete(message.code);
      call.pedirSenhaDaSala(
        message.code,
        message.tentativaErrada,
        message.texto,
      );
      return;
    case "sala:rede:credenciais": {
      const senhaDaSala =
        message.secretMode === "room-password"
          ? senhasDasSalas.get(message.code)
          : undefined;
      useVpn.getState().receberCredenciais(message, senhaDaSala);
      return;
    }
    case "sala:rede:estado":
      useVpn.getState().atualizarEstado(message);
      // Keeps the VPN button next to the room name (and the sidebar badge)
      // counting in real time as people join or leave the tunnel.
      call.atualizarRedeDaSala(message.code, {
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
      if (message.texto) avisar(translateServerMessage(message.message));
      if (message.rede) {
        const texto = translateServerMessage(message.message);
        // The server refused (full, no permission): do not keep a tunnel it is
        // not counting. The button stays in the error state for a retry.
        useVpn.getState().limpar();
        useVpn.setState({ phase: "error", error: texto });
        avisar(texto);
      }
      return;
    case "acesso-negado":
      // The room exists, but the exception of @all/role/account does not allow entry.
      call.fecharPedidoDeSenha();
      avisar(translateServerMessage(message.message));
      return;
    case "acesso-removido":
      // Permission was taken with the person inside: leave the call. The App
      // closes the chat alone when `sala` becomes null.
      useVpn.getState().limpar();
      desmontarPares();
      sinalizacao.salaParaRetomar = null;
      useCall.getState().definirSala(null);
      void cameraActions.stopCamera();
      avisar(translateServerMessage(message.message));
      return;
    case "sala-apagada":
      // Same output as "access removed", with its own reason.
      useVpn.getState().limpar();
      desmontarPares();
      sinalizacao.salaParaRetomar = null;
      useCall.getState().definirSala(null);
      void cameraActions.stopCamera();
      avisar(translateServerMessage(message.message));
      return;
    case "error":
      avisar(translateServerMessage(message.message));
      return;
    case "ping":
      return;
  }
}

// Cleaning connections.
function desmontarPares(): void {
  for (const par of pares.listar()) removerAudioDoParticipante(par.id);
  pares.removerTodos();
  useCamera.getState().clearRemoteStreams();
  useCall.getState().sincronizarParticipantes([]);
  atualizarTransmissoes();
}

// Connection and identity actions.
export function start(mostrarAviso: Aviso): void {
  avisar = mostrarAviso;
  // The saved output is valid from the first sound; the context doesn't even exist yet.
  void definirSaida(useAudio.getState().saidaId);
  sinalizacao.aoReceber(tratar);
  sinalizacao.aoMudarEstado(
    ({ conectado, reconectando, desistiu, incompativel }) => {
      const call = useCall.getState();
      // Without a server, entry alone will not happen: the modal needs
      // appears — this is where the address is changed.
      if (incompativel || desistiu)
        useCall.setState({ entrandoSozinho: false });
      if (incompativel) {
        desmontarPares();
        call.definirIncompatibilidade(incompativel);
        call.definirSituacao("sem-conexao");
        return;
      }
      if (desistiu) {
        desmontarPares();
        call.definirSituacao("sem-conexao");
        return;
      }
      call.definirSituacao(
        conectado ? "conectado" : reconectando ? "reconectando" : "conectando",
      );
    },
  );
  sinalizacao.aoMedirLatencia((ms) => useCall.getState().definirLatencia(ms));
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
      if (!useCall.getState().autenticado) return;
      if (sinalizacao.estado.incompativel) return;
      // A quick glance at another app should not tear down a healthy socket.
      if (escondeu < 1500 && sinalizacao.estado.conectado) return;
      sinalizacao.retomarSilencioso();
    });
  }
  prepararAudio();
  // Anyone who has already entered with a temporary name enters alone: ​​the credentials will
  // on first contact, and the input modal waits instead of blinking.
  // In server mode, the remembered session (refresh) has priority.
  const sessaoSalva = readRefresh();
  const lembrado = rememberedName();
  if (sessaoSalva) {
    sinalizacao.refreshToken = sessaoSalva.refresh;
    useCall.setState({ entrandoSozinho: true });
  } else if (lembrado) {
    sinalizacao.credenciais = { type: "guest", name: lembrado };
    useCall.setState({ entrandoSozinho: true });
  }
  sinalizacao.conectar();
  document.addEventListener("pointerdown", releasePlayback, {
    passive: true,
  });
  document.addEventListener("keydown", releasePlayback, { passive: true });
}

export function entrarComoVisitante(name: string): void {
  rememberName(name);
  // Entering as a guest means choosing not to use the remembered account.
  sinalizacao.refreshToken = null;
  forgetRefresh();
  sinalizacao.credenciais = { type: "guest", name: name };
  sinalizacao.enviar(sinalizacao.credenciais);
}

export function entrarComConta(
  tipo: "login" | "register",
  username: string,
  password: string,
  lembrar = true,
): void {
  // With account, the temporary name is no longer valid: otherwise the next opening
  // I would enter alone as a guest.
  forgetName();
  lembrarSessao = lembrar;
  if (!lembrar) {
    forgetRefresh();
    sinalizacao.refreshToken = null;
  }
  // The password remains only until the response; then the person who reconnects is the refresher.
  sinalizacao.credenciais = { type: tipo, username, password };
  sinalizacao.enviar({ type: tipo, username, password });
}

/**
 * Google Login: the ID token came from GIS and the nonce has already been registered.
 */
export function entrarComGoogle(
  credencial: string,
  desafio: string,
  lembrar = true,
): void {
  forgetName();
  lembrarSessao = lembrar;
  if (!lembrar) {
    forgetRefresh();
    sinalizacao.refreshToken = null;
  }
  sinalizacao.credenciais = null;
  sinalizacao.enviar({ type: "login:google", credencial, desafio });
}

/**
 * Registers the nonce before opening the Google picker (single use, 5 min).
 */
export function pedirDesafioGoogle(nonce: string): void {
  sinalizacao.enviar({ type: "google:desafio", nonce });
}

export function sairDaConta(): void {
  sinalizacao.enviar({ type: "logout" });
  forgetName();
  terminarSessao(null);
}

// Room actions.
/**
 * Room passwords used in this session, to re-enter without asking again —
 * when returning from a fall, for example. They remain only in memory: a password does not
 * survives when closing the application.
 */
const senhasDasSalas = new Map<string, string>();
let senhaPendenteDaCriacao: string | null = null;

export function entrarNaSala(codigo: string, password?: string): void {
  if (useCall.getState().sala?.code && useCall.getState().sala?.code !== codigo)
    useVpn.getState().limpar();
  if (useCall.getState().salaDeTexto)
    useCall.getState().definirSalaDeTexto(null);
  if (useCall.getState().sala?.code === codigo) return;
  const guardada = password ?? senhasDasSalas.get(codigo);
  if (password) senhasDasSalas.set(codigo, password);
  sinalizacao.enviar({ type: "join-room", code: codigo, password: guardada });
}

export interface OpcoesDeCriacaoDeSala {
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
}: OpcoesDeCriacaoDeSala = {}): void {
  const codigoLimpo = codigo?.trim();
  if (password) {
    senhaPendenteDaCriacao = password;
    if (codigoLimpo) senhasDasSalas.set(codigoLimpo.toUpperCase(), password);
  }
  sinalizacao.enviar({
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
export function definirRedeDaSala(
  codigo: string,
  dados: { ativo: boolean; capacidade: number },
): void {
  sinalizacao.enviar({
    type: "sala:rede:definir",
    code: codigo.toUpperCase(),
    ativo: Boolean(dados.ativo),
    capacidade: dados.capacidade,
  });
}

/** Ask for credentials after the consent/install flow is ready. */
export function entrarNaRedeDaSala(codigo: string): void {
  sinalizacao.enviar({ type: "sala:rede:entrar", code: codigo.toUpperCase() });
}

/** Tell the server whether this client actually connected to the tunnel. */
export function reportarConexaoDaRede(
  codigo: string,
  conectado: boolean,
  ip?: string,
): void {
  sinalizacao.enviar({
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
  senhasDasSalas.delete(codigo);
}

/** Moderation: move a participant to another voice room. */
export function moverMembro(peerId: string, codigo: string): void {
  sinalizacao.enviar({
    type: "mover-membro",
    para: peerId,
    sala: codigo.toUpperCase(),
  });
}

/** Moderation menu: ban by IP, server mute and server deafen. */
export function moderarUsuario(
  acao: "banir" | "mutar" | "ensurdecer",
  alvo: { id?: string; contaId?: string; nome?: string; tag?: string },
  valor?: boolean,
  motivo?: string,
  alvoTipo?: "ip" | "tag",
): void {
  sinalizacao.enviar({
    type: "moderacao:usuario",
    acao,
    alvo,
    ...(alvoTipo ? { alvoTipo } : {}),
    ...(valor === undefined ? {} : { valor }),
    ...(motivo ? { motivo } : {}),
  });
}

export function sairDaSala(): void {
  useVpn.getState().limpar();
  som("left");
  sinalizacao.enviar({ type: "leave-room" });
  desmontarPares();
  useCall.getState().definirSala(null);
  sinalizacao.salaParaRetomar = null;
  void manterChamadaNativa(false);
  if (useStreaming.getState().compartilhando) void stopStreaming();
  pararMicrofone();
  void cameraActions.stopCamera();
  anunciarPresenca();
}

// Audio and microphone actions.
export const setMicrophoneCapture = acoesDeAudio.setMicrophoneCapture;
export const alternarMicrofone = acoesDeAudio.alternarMicrofone;
const pararMicrofone = acoesDeAudio.pararMicrofone;
export const alternarSurdez = acoesDeAudio.alternarSurdez;
export const alternarSoSom = acoesDeAudio.alternarSoSom;
export const ajustarVolumeGeral = acoesDeAudio.ajustarVolumeGeral;
export const ajustarVolumeDoParticipante =
  acoesDeAudio.ajustarVolumeDoParticipante;
export const ajustarGanhoDoMicrofone = acoesDeAudio.ajustarGanhoDoMicrofone;
export const ajustarSensibilidade = acoesDeAudio.ajustarSensibilidade;
export const trocarPreferenciasDoMicrofone =
  acoesDeAudio.trocarPreferenciasDoMicrofone;
export const trocarMicrofone = acoesDeAudio.trocarMicrofone;
export const trocarSaida = acoesDeAudio.trocarSaida;
export const trocarModoDeSupressao = acoesDeAudio.trocarModoDeSupressao;
export const microphoneLevel = acoesDeAudio.microphoneLevel;

// Screen sharing and system audio.
export const openScreenSelector = acoesDeTransmissao.openScreenSelector;
export const startStreaming = acoesDeTransmissao.startStreaming;
export const stopStreaming = acoesDeTransmissao.stopStreaming;

export const estadoDaProtecao = acoesDeTransmissao.estadoDaProtecao;
export const fluxoDaTransmissaoDe = acoesDeTransmissao.fluxoDaTransmissaoDe;
export const temSomDaTransmissao = acoesDeTransmissao.temSomDaTransmissao;

/**
 * Audio numbers as it actually is: this is what answers "why is it
 * sounding metallic?" Different rate between context and capture means
 * resampling; one channel only in shared sound means mono.
 */
export function diagnosticoDeAudio() {
  const doContexto = contextData();
  const mic = estadoDoMicrofone.bruto?.getAudioTracks()[0]?.getSettings();
  const sistema = estadoDaTransmissao.somBruto ?? estadoDaTransmissao.som;
  const sound = sistema?.getAudioTracks()[0]?.getSettings();
  return {
    contexto: doContexto,
    microfone: mic
      ? { taxa: mic.sampleRate ?? null, canais: mic.channelCount ?? null }
      : null,
    transmissao: sound
      ? { taxa: sound.sampleRate ?? null, canais: sound.channelCount ?? null }
      : null,
  };
}

/**
 * Sets the volume saved before creating the audio context.
 */
export function prepararAudio(): void {
  setMasterVolume(useAudio.getState().volumeGeral, useAudio.getState().surdo);
}

/**
 * Publishes a synthetic sound as if it were the system sound.
 *
 * It exists for end-to-end routes: in the browser path there is no
 * screenshot, and without sound from the transmission the other side would have no channel
 * for the volume controls and the stage to exercise. It is never called by the app.
 */
export async function publicarSomDaTransmissaoParaTeste(
  stream: MediaStream | null,
): Promise<void> {
  estadoDaTransmissao.som = stream;
  estadoDaTransmissao.somBruto = stream;
  // The sound is generated inside: nothing from the app enters it, so there is no feedback
  // to remove and the capture can be treated as "deletion at source".
  estadoDaTransmissao.capturaExcluiProprio = true;
  useStreaming.getState().definirCompartilhando(Boolean(stream));
  await pares.atualizarTracks();
  anunciarPresenca();
  atualizarTransmissoes();
}

export { DEFAULTS };

/**
 * Inspection surface for end-to-end routes. Stay out of
 *  normal path: the caller is just src/testing/exposure.ts.
 */
/**
 * The channel with the server, for modules that talk to it alone (the chat).
 */
export const canalDeSinalizacao = (): ClienteDeSinalizacao => sinalizacao;

/**
 * Retry now, skipping the reconnect backoff. Used by the server recovery screen.
 */
export function reconectarAgora(): void {
  sinalizacao.reconectarAgora();
}

export const internos = () => ({
  pares,
  sinalizacao,
  microfoneBruto: estadoDoMicrofone.bruto,
  microfoneProcessado: estadoDoMicrofone.processado,
  telaStream: estadoDaTransmissao.telaStream,
  somDaTransmissao: estadoDaTransmissao.som,
  somDaTransmissaoBruto: estadoDaTransmissao.somBruto,
  capturaExcluiProprio: estadoDaTransmissao.capturaExcluiProprio,
});

/**
 * What I'm broadcasting right now, for the local preview.
 */
export const fluxoDaMinhaTela = acoesDeTransmissao.fluxoDaMinhaTela;
