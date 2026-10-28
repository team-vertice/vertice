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
import type { SinalWebRTC } from "@/types/signaling";
import type { Qualidade, TipoDeCanal } from "@/types/domain";
import { ajustarSdpDoAudio } from "./sdp";
import { aplicarQualidadeDeEnvio } from "./qualidade";

export interface Par {
  id: string;
  conexao: RTCPeerConnection;
  fluxoRemoto: MediaStream;
  candidatosPendentes: RTCIceCandidateInit[];
  ofertante: boolean;
  relogioDeQueda: number | null;
  avisouFalha: boolean;
}

export interface TracksLocais {
  microfone: MediaStreamTrack | null;
  somDaTransmissao: MediaStreamTrack | null;
  tela: MediaStreamTrack | null;
}

/**
 * A track that is actually coming out, as the test scripts read it.
 */
export interface TrilhaEnviada {
  tipo: "microfone" | "somDaTela" | "tela";
  track: MediaStreamTrack | null;
  /**
 * Bits per second ceiling applied when sending, if applicable.
 */
  maxBitrate: number | null;
}

export interface OpcoesDosPares {
  iceServers: () => RTCIceServer[];
  tracksLocais: () => TracksLocais;
  qualidade: () => Qualidade;
  enviarSinal: (para: string, sinal: SinalWebRTC) => void;
  meuId: () => string | null;
  aoReceberAudio: (peerId: string, track: MediaStreamTrack, tipo: TipoDeCanal) => void;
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
export const direcaoDoPar = (ehBot: boolean): RTCRtpTransceiverDirection =>
  ehBot ? "recvonly" : "sendrecv";

export class GerenciadorDePares {
  private pares = new Map<string, Par>();

  constructor(private opcoes: OpcoesDosPares) {}

  obter(id: string): Par | undefined {
    return this.pares.get(id);
  }

  listar(): Par[] {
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
  trilhasEnviadas(): TrilhaEnviada[] {
    const porTipo = new Map<TrilhaEnviada["tipo"], TrilhaEnviada>();
    for (const par of this.pares.values()) {
      if (par.conexao.connectionState === "closed") continue;
      const audio = this.canaisDe(par.conexao, "audio");
      const video = this.canaisDe(par.conexao, "video");
      const canais: [TrilhaEnviada["tipo"], RTCRtpTransceiver | undefined][] = [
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

  garantir(id: string, ofertante: boolean): Par {
    const existente = this.pares.get(id);
    if (existente) return existente;

    const conexao = new RTCPeerConnection({
      iceServers: this.opcoes.iceServers(),
    });
    const par: Par = {
      id,
      conexao,
      fluxoRemoto: new MediaStream(),
      candidatosPendentes: [],
      ofertante,
      relogioDeQueda: null,
      avisouFalha: false,
    };
    this.pares.set(id, par);

    conexao.onicecandidate = ({ candidate }) => {
      if (candidate)
        this.opcoes.enviarSinal(id, {
          type: "candidate",
          candidate: candidate.toJSON(),
        });
    };

    conexao.onconnectionstatechange = () => {
      const estado = conexao.connectionState;
      this.opcoes.aoMudarEstado(id, estado);

      if (estado === "connected") {
        if (par.relogioDeQueda) clearTimeout(par.relogioDeQueda);
        par.avisouFalha = false;
        if (!this.opcoes.ehBot(id))
          void aplicarQualidadeDeEnvio(
            conexao,
            this.opcoes.qualidade(),
            this.canaisDe(conexao, "audio"),
          );
        return;
      }
      if (estado === "disconnected") {
        if (par.relogioDeQueda) clearTimeout(par.relogioDeQueda);
        par.relogioDeQueda = window.setTimeout(() => {
          if (conexao.connectionState === "disconnected") this.reatar(par);
        }, 6000);
        return;
      }
      if (estado === "failed") this.reatar(par);
    };

    conexao.ontrack = ({ track, transceiver }) => {
      if (!par.fluxoRemoto.getTracks().some((item) => item.id === track.id))
        par.fluxoRemoto.addTrack(track);

      if (track.kind === "audio") {
        // The order of the m-lines is fixed: voice, then broadcast sound.
        const canais = this.canaisDe(conexao, "audio");
        const tipo: TipoDeCanal =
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

  async tratarSinal(de: string, sinal: SinalWebRTC): Promise<void> {
    const par = this.garantir(de, false);
    const conexao = par.conexao;
    try {
      if (sinal.type === "offer") {
        if (conexao.signalingState !== "stable") {
          const educado = String(this.opcoes.meuId()) < String(de);
          if (!educado) return;
          await conexao.setLocalDescription({ type: "rollback" });
        }
        await conexao.setRemoteDescription(sinal.description);
        await this.despejarCandidatos(par);
        await this.anexarTracks(conexao, par.id);
        const resposta = await conexao.createAnswer();
        resposta.sdp = resposta.sdp
          ? ajustarSdpDoAudio(resposta.sdp, this.opcoes.qualidade().audio)
          : resposta.sdp;
        await conexao.setLocalDescription(resposta);
        this.opcoes.enviarSinal(de, {
          type: "answer",
          description: conexao.localDescription!,
        });
        return;
      }
      if (sinal.type === "answer") {
        if (conexao.signalingState !== "have-local-offer") return;
        await conexao.setRemoteDescription(sinal.description);
        await this.despejarCandidatos(par);
        return;
      }
      if (conexao.remoteDescription)
        await conexao.addIceCandidate(sinal.candidate);
      else par.candidatosPendentes.push(sinal.candidate);
    } catch (erro) {
      console.error(`Sinal ${sinal.type} de ${de} rejeitado:`, erro);
    }
  }

  private async ofertar(par: Par): Promise<void> {
    const conexao = par.conexao;
    this.garantirTransceivers(conexao, par.id);
    await this.anexarTracks(conexao, par.id);
    const oferta = await conexao.createOffer();
    oferta.sdp = oferta.sdp
      ? ajustarSdpDoAudio(oferta.sdp, this.opcoes.qualidade().audio)
      : oferta.sdp;
    await conexao.setLocalDescription(oferta);
    this.opcoes.enviarSinal(par.id, {
      type: "offer",
      description: conexao.localDescription!,
    });
  }

  /**
 * Fixed layout: audio 0 = microphone, audio 1 = system sound, video 0 = screen.
 */
  private garantirTransceivers(conexao: RTCPeerConnection, peerId: string): void {
    if (conexao.getTransceivers().length) return;
    const direcao = direcaoDoPar(this.opcoes.ehBot(peerId));
    conexao.addTransceiver("audio", { direction: direcao });
    conexao.addTransceiver("audio", { direction: direcao });
    conexao.addTransceiver("video", { direction: direcao });
  }

  private canaisDe(
    conexao: RTCPeerConnection,
    tipo: "audio" | "video",
  ): RTCRtpTransceiver[] {
    const todos = conexao
      .getTransceivers()
      .filter(
        (item) =>
          (item.receiver.track?.kind ?? item.sender.track?.kind) === tipo,
      );
    // The associates (with mid) are those who are actually in the negotiation.
    const associados = todos.filter((item) => item.mid !== null);
    return associados.length ? associados : todos;
  }

  private async anexarTracks(conexao: RTCPeerConnection, peerId: string): Promise<void> {
    const receberSomente = this.opcoes.ehBot(peerId);
    const { microfone, somDaTransmissao, tela } = this.opcoes.tracksLocais();
    const audio = this.canaisDe(conexao, "audio");
    const video = this.canaisDe(conexao, "video");
    await this.anexar(audio[0], microfone, receberSomente);
    await this.anexar(audio[1], somDaTransmissao, receberSomente);
    await this.anexar(video[0], tela, receberSomente);
    if (tela && !receberSomente)
      await aplicarQualidadeDeEnvio(conexao, this.opcoes.qualidade(), audio);
  }

  private async anexar(
    transceiver: RTCRtpTransceiver | undefined,
    track: MediaStreamTrack | null,
    receberSomente = false,
  ): Promise<void> {
    if (!transceiver) return;
    const direcao = direcaoDoPar(receberSomente);
    if (transceiver.direction !== direcao) transceiver.direction = direcao;
    // With a bot there is nothing to send: not even the track is attached (the browser
    // recusaria mandar de qualquer forma, mas assim nem existe candidato).
    await transceiver.sender.replaceTrack(receberSomente ? null : (track ?? null));
  }

  private async despejarCandidatos(par: Par): Promise<void> {
    const pendentes = par.candidatosPendentes;
    par.candidatosPendentes = [];
    for (const candidato of pendentes)
      await par.conexao
        .addIceCandidate(candidato)
        .catch((erro) => console.warn("Candidato ICE descartado:", erro));
  }

  private reatar(par: Par): void {
    console.warn(`Conexão com ${par.id} caiu; tentando de novo.`);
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
