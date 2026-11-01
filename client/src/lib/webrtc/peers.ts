// Connections with participants.
//
// Rules that came from real bugs and need to survive:
// 1. Only those who offer create transceivers. Whoever responds uses those who are born from
// setRemoteDescription — creating your own left tracks on transceivers
// ghost and the other side received everything silent.
// 2. The direction is forced to sendrecv when attaching: whoever responds receives
// "recvonly" and without that the audio never comes out.
// 3. Crossed offers: whoever has the smallest ID gives in and rolls back; the other ignores it.
// 4. "disconnected" usually resolves itself; just "failed" (or insistence)
// triggers reset from ICE.
import type { WebRTCSignal } from "@/types/signaling-internal";
import type { Quality, ChannelType } from "@/types/domain";
import { adjustAudioSdp } from "./sdp";
import { usableIceServers } from "./ice";
import { aplicarQualidadeDeEnvio } from "./quality";

export interface Peer {
  id: string;
  conexao: RTCPeerConnection;
  fluxoRemoto: MediaStream;
  candidatosPendentes: RTCIceCandidateInit[];
  ofertante: boolean;
  relogioDeQueda: number | null;
  avisouFalha: boolean;
}

export interface LocalTracks {
  microfone: MediaStreamTrack | null;
  somDaTransmissao: MediaStreamTrack | null;
  tela: MediaStreamTrack | null;
}

/**
 * A track that is actually coming out, as the test scripts read it.
 */
export interface SentTrack {
  tipo: "microfone" | "somDaTela" | "tela";
  track: MediaStreamTrack | null;
  /**
 * Bits per second ceiling applied when sending, if applicable.
 */
  maxBitrate: number | null;
}

export interface PeerOptions {
  iceServers: () => RTCIceServer[];
  tracksLocais: () => LocalTracks;
  qualidade: () => Quality;
  enviarSinal: (para: string, sinal: WebRTCSignal) => void;
  meuId: () => string | null;
  aoReceberAudio: (peerId: string, track: MediaStreamTrack, tipo: ChannelType) => void;
  aoMudarVideo: (peerId: string) => void;
  aoMudarEstado: (peerId: string, estado: RTCPeerConnectionState) => void;
  /**
 * Is the peer a bot? Bot doesn't receive media: we don't send anything to it.
 */
  ehBot: (peerId: string) => boolean;
  aoFalhar: (peerId: string) => void;
}

/**
 * Direction of our m-lines with a pair.
 *
 * With people it is `sendrecv` (they speak and listen). With **bot** it is `recvonly`: the person
 * continues listening to the radio/seeing the screen that the bot publishes, and the bot **doesn't**
 * receives a microphone, sound from the screen or anyone else’s screen — not even if they ask
 * `sendrecv` on the offer, because whoever decides what comes out is our side.
 */
export const peerDirection = (ehBot: boolean): RTCRtpTransceiverDirection =>
  ehBot ? "recvonly" : "sendrecv";

export class PeerManager {
  private pares = new Map<string, Peer>();

  constructor(private opcoes: PeerOptions) {}

  obter(id: string): Peer | undefined {
    return this.pares.get(id);
  }

  listar(): Peer[] {
    return [...this.pares.values()];
  }

  /**
 * What's coming out now, with bandwidth capping applied to each track.
 *
 * End-to-end itineraries need this to ensure quality and rate
 * sending, and the transceiver layout is fixed (audio 0 = microphone, audio 1
 * = broadcast sound, video 0 = screen): you can tell the type of each channel
 * without guessing from the track label. If there is more than one participant, the
 * first defines the set — local tracks are the same for everyone.
 */
  trilhasEnviadas(): SentTrack[] {
    const porTipo = new Map<SentTrack["tipo"], SentTrack>();
    for (const par of this.pares.values()) {
      if (par.conexao.connectionState === "closed") continue;
      const audio = this.canaisDe(par.conexao, "audio");
      const video = this.canaisDe(par.conexao, "video");
      const canais: [SentTrack["tipo"], RTCRtpTransceiver | undefined][] = [
        ["microfone", audio[0]],
        ["somDaTela", audio[1]],
        ["tela", video[0]],
      ];
      for (const [tipo, canal] of canais) {
        if (!canal || porTipo.has(tipo)) continue;
        porTipo.set(tipo, {
          tipo,
          track: canal.sender.track,
          maxBitrate: this.limiteDeEnvio(canal.sender),
        });
      }
    }
    return [...porTipo.values()];
  }

  /**
 * Channel labels negotiated with a participant, in the fixed layout.
 *
 * Tells you which channels exist (voice, broadcast, screen), whether they have a signal:
 * one channel can be negotiated and muted while the other side does not produce
 * nothing. It's what scripts use to wait for the other side to appear.
 */
  trilhasRecebidas(id: string): string[] {
    const par = this.pares.get(id);
    if (!par) return [];
    const audio = this.canaisDe(par.conexao, "audio");
    const video = this.canaisDe(par.conexao, "video");
    const canais: [string, RTCRtpTransceiver | undefined][] = [
      ["voz", audio[0]],
      ["transmissao", audio[1]],
      ["tela", video[0]],
    ];
    return canais
      .filter(([, canal]) => {
        const track = canal?.receiver.track;
        return Boolean(track) && track!.readyState !== "ended";
      })
      .map(([rotulo]) => rotulo);
  }

  /**
 * The ceiling applied to shipping; connection closed or missing parameter becomes null.
 */
  private limiteDeEnvio(sender: RTCRtpSender): number | null {
    try {
      return sender.getParameters().encodings?.[0]?.maxBitrate ?? null;
    } catch {
      return null;
    }
  }

  garantir(id: string, ofertante: boolean): Peer {
    const existente = this.pares.get(id);
    if (existente) return existente;

    const connection = new RTCPeerConnection({
      iceServers: usableIceServers(this.opcoes.iceServers()),
    });
    const par: Peer = {
      id,
      conexao: connection,
      fluxoRemoto: new MediaStream(),
      candidatosPendentes: [],
      ofertante,
      relogioDeQueda: null,
      avisouFalha: false,
    };
    this.pares.set(id, par);

    connection.onicecandidate = ({ candidate }) => {
      if (candidate)
        this.opcoes.enviarSinal(id, {
          type: "candidate",
          candidate: candidate.toJSON(),
        });
    };

    connection.onconnectionstatechange = () => {
      const state = connection.connectionState;
      this.opcoes.aoMudarEstado(id, state);

      if (state === "connected") {
        if (par.relogioDeQueda) clearTimeout(par.relogioDeQueda);
        par.avisouFalha = false;
        if (!this.opcoes.ehBot(id))
          void aplicarQualidadeDeEnvio(
            connection,
            this.opcoes.qualidade(),
            this.canaisDe(connection, "audio"),
          );
        return;
      }
      if (state === "disconnected") {
        if (par.relogioDeQueda) clearTimeout(par.relogioDeQueda);
        par.relogioDeQueda = window.setTimeout(() => {
          if (connection.connectionState === "disconnected") this.reatar(par);
        }, 6000);
        return;
      }
      if (state === "failed") this.reatar(par);
    };

    connection.ontrack = ({ track, transceiver }) => {
      if (!par.fluxoRemoto.getTracks().some((item) => item.id === track.id))
        par.fluxoRemoto.addTrack(track);

      if (track.kind === "audio") {
        // The order of the m-lines is fixed: voice, then broadcast sound.
        const canais = this.canaisDe(connection, "audio");
        const tipo: ChannelType =
          canais.indexOf(transceiver) === 1 ? "transmissao" : "voz";
        this.opcoes.aoReceberAudio(id, track, tipo);
        return;
      }

      const sincronizar = () => this.opcoes.aoMudarVideo(id);
      track.addEventListener("unmute", sincronizar);
      track.addEventListener("mute", sincronizar);
      track.addEventListener("ended", sincronizar);
      sincronizar();
    };

    if (ofertante) void this.ofertar(par);
    return par;
  }

  remover(id: string): void {
    const par = this.pares.get(id);
    if (!par) return;
    if (par.relogioDeQueda) clearTimeout(par.relogioDeQueda);
    par.conexao.close();
    this.pares.delete(id);
  }

  removerTodos(): void {
    for (const id of [...this.pares.keys()]) this.remover(id);
  }

  /**
 * Reapplies local tracks to all connections (mute, screen, etc.).
 */
  async atualizarTracks(): Promise<void> {
    for (const par of this.pares.values()) await this.anexarTracks(par.conexao, par.id);
  }

  async tratarSinal(de: string, sinal: WebRTCSignal): Promise<void> {
    const par = this.garantir(de, false);
    const connection = par.conexao;
    try {
      if (sinal.type === "offer") {
        if (connection.signalingState !== "stable") {
          const educado = String(this.opcoes.meuId()) < String(de);
          if (!educado) return;
          await connection.setLocalDescription({ type: "rollback" });
        }
        await connection.setRemoteDescription(sinal.description);
        await this.despejarCandidatos(par);
        await this.anexarTracks(connection, par.id);
        const resposta = await connection.createAnswer();
        resposta.sdp = resposta.sdp
          ? adjustAudioSdp(resposta.sdp, this.opcoes.qualidade().audio)
          : resposta.sdp;
        await connection.setLocalDescription(resposta);
        this.opcoes.enviarSinal(de, {
          type: "answer",
          description: connection.localDescription!,
        });
        return;
      }
      if (sinal.type === "answer") {
        if (connection.signalingState !== "have-local-offer") return;
        await connection.setRemoteDescription(sinal.description);
        await this.despejarCandidatos(par);
        return;
      }
      if (connection.remoteDescription)
        await connection.addIceCandidate(sinal.candidate);
      else par.candidatosPendentes.push(sinal.candidate);
    } catch (failure) {
      console.error(`Sinal ${sinal.type} de ${de} rejeitado:`, failure);
    }
  }

  private async ofertar(par: Peer): Promise<void> {
    const connection = par.conexao;
    this.garantirTransceivers(connection, par.id);
    await this.anexarTracks(connection, par.id);
    const oferta = await connection.createOffer();
    oferta.sdp = oferta.sdp
      ? adjustAudioSdp(oferta.sdp, this.opcoes.qualidade().audio)
      : oferta.sdp;
    await connection.setLocalDescription(oferta);
    this.opcoes.enviarSinal(par.id, {
      type: "offer",
      description: connection.localDescription!,
    });
  }

  /**
 * Fixed layout: audio 0 = microphone, audio 1 = system sound, video 0 = screen.
 */
  private garantirTransceivers(connection: RTCPeerConnection, peerId: string): void {
    if (connection.getTransceivers().length) return;
    const direcao = peerDirection(this.opcoes.ehBot(peerId));
    connection.addTransceiver("audio", { direction: direcao });
    connection.addTransceiver("audio", { direction: direcao });
    connection.addTransceiver("video", { direction: direcao });
  }

  private canaisDe(
    connection: RTCPeerConnection,
    tipo: "audio" | "video",
  ): RTCRtpTransceiver[] {
    const all = connection
      .getTransceivers()
      .filter(
        (item) =>
          (item.receiver.track?.kind ?? item.sender.track?.kind) === tipo,
      );
    // The associates (with mid) are those who are actually in the negotiation.
    const associados = all.filter((item) => item.mid !== null);
    return associados.length ? associados : all;
  }

  private async anexarTracks(connection: RTCPeerConnection, peerId: string): Promise<void> {
    const receberSomente = this.opcoes.ehBot(peerId);
    const { microfone, somDaTransmissao, tela: screen } = this.opcoes.tracksLocais();
    const audio = this.canaisDe(connection, "audio");
    const video = this.canaisDe(connection, "video");
    await this.anexar(audio[0], microfone, receberSomente);
    await this.anexar(audio[1], somDaTransmissao, receberSomente);
    await this.anexar(video[0], screen, receberSomente);
    if (screen && !receberSomente)
      await aplicarQualidadeDeEnvio(connection, this.opcoes.qualidade(), audio);
  }

  private async anexar(
    transceiver: RTCRtpTransceiver | undefined,
    track: MediaStreamTrack | null,
    receberSomente = false,
  ): Promise<void> {
    if (!transceiver) return;
    const direcao = peerDirection(receberSomente);
    if (transceiver.direction !== direcao) transceiver.direction = direcao;
    // With a bot there is nothing to send: not even the track is attached (the browser
    // would refuse to send it anyway, but this way there is not even a candidate).
    await transceiver.sender.replaceTrack(receberSomente ? null : (track ?? null));
  }

  private async despejarCandidatos(par: Peer): Promise<void> {
    const pendentes = par.candidatosPendentes;
    par.candidatosPendentes = [];
    for (const candidato of pendentes)
      await par.conexao
        .addIceCandidate(candidato)
        .catch((error) => console.warn("Candidato ICE descartado:", error));
  }

  private reatar(par: Peer): void {
    console.warn(`Connection to ${par.id} dropped; retrying.`);
    try {
      par.conexao.restartIce();
    } catch {
      /*
 * browser without restartIce: the new offer resolves
 */
    }
    const tentar = () => void this.ofertar(par).catch(() => undefined);
    // Whoever offered tries first; the other takes over if nothing happens.
    if (par.ofertante) tentar();
    else
      window.setTimeout(() => {
        if (par.conexao.connectionState !== "connected") tentar();
      }, 4000);

    if (!par.avisouFalha && par.conexao.connectionState === "failed") {
      par.avisouFalha = true;
      this.opcoes.aoFalhar(par.id);
    }
  }
}
