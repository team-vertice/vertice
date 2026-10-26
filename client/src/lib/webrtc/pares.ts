// Conexões com os participantes.
//
// Regras que vieram de bugs reais e precisam sobreviver:
// 1. Só quem oferta cria transceivers. Quem responde usa os que nascem do
//    setRemoteDescription — criar os próprios deixava as tracks em transceivers
//    fantasma e o outro lado recebia tudo mudo.
// 2. A direção é forçada para sendrecv ao anexar: quem responde recebe
//    "recvonly" e sem isso o áudio nunca sai.
// 3. Ofertas cruzadas: quem tem o id menor cede e faz rollback; o outro ignora.
// 4. "disconnected" costuma se resolver sozinho; só "failed" (ou insistência)
//    dispara reinício de ICE.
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

/** Uma trilha que está de fato saindo, como os roteiros de teste a leem. */
export interface TrilhaEnviada {
  tipo: "microfone" | "somDaTela" | "tela";
  track: MediaStreamTrack | null;
  /** Teto de bits por segundo aplicado no envio, quando houver. */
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
  /** O par é um bot? Bot não recebe mídia: para ele, a gente não envia nada. */
  ehBot: (peerId: string) => boolean;
  aoFalhar: (peerId: string) => void;
}

/**
 * Direção das nossas m-lines com um par.
 *
 * Com pessoas é `sendrecv` (falam e ouvem). Com **bot** é `recvonly`: a pessoa
 * continua ouvindo o rádio/vendo a tela que o bot publica, e o bot **não**
 * recebe microfone, som da tela nem tela de ninguém — nem se ele pedir
 * `sendrecv` na oferta, porque quem decide o que sai é o nosso lado.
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
   * O que está saindo agora, com o limite de banda aplicado em cada trilha.
   *
   * Os roteiros de ponta a ponta precisam disso para conferir qualidade e taxa
   * de envio, e o layout de transceivers é fixo (áudio 0 = microfone, áudio 1
   * = som da transmissão, vídeo 0 = tela): dá para dizer o tipo de cada canal
   * sem adivinhar pelo rótulo da track. Havendo mais de um participante, o
   * primeiro define o conjunto — as trilhas locais são as mesmas para todos.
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
   * Rótulos dos canais negociados com um participante, no layout fixo.
   *
   * Diz quais canais existem (voz, transmissão, tela), não se estão com sinal:
   * um canal pode estar negociado e mudo enquanto o outro lado não produz
   * nada. É o que os roteiros usam para esperar o outro lado aparecer.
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

  /** O teto aplicado no envio; conexão fechada ou parâmetro ausente vira null. */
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
        // A ordem das m-lines é fixa: voz, depois som da transmissão.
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

  /** Reaplica as tracks locais em todas as conexões (mudo, tela, etc.). */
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

  /** Layout fixo: áudio 0 = microfone, áudio 1 = som do sistema, vídeo 0 = tela. */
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
    // Os associados (com mid) são os que estão de fato na negociação.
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
    // Com bot não há o que enviar: nem a track fica anexada (o navegador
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
      /* navegador sem restartIce: a oferta nova resolve */
    }
    const tentar = () => void this.ofertar(par).catch(() => undefined);
    // Quem ofertou tenta primeiro; o outro assume se nada acontecer.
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
