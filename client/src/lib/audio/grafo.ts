// Grafo de reprodução: um único AudioContext para tudo que o app toca.
//
// Por que um só: o medidor da proteção contra retorno precisa escutar a MESMA
// saída que vai para os alto-falantes, e nós de contextos diferentes nem se
// conectam. Além disso, criar uma segunda fonte para uma track remota já
// consumida devolve silêncio no Chromium — então cada track tem exatamente um
// caminho aqui.
import { AUDIO } from "@/config";
import type { TipoDeCanal } from "@/types/domain";

interface SaidaDeParticipante {
  elemento: HTMLAudioElement;
  ganho: GainNode | null;
  fonte: MediaStreamAudioSourceNode | null;
  tipo: TipoDeCanal;
  /** Só na voz, e ligado ANTES do volume: quem você silenciou continua
   *  aparecendo como falando — você é que escolheu não ouvir. */
  medidor: AnalyserNode | null;
  amostras: Float32Array<ArrayBuffer> | null;
}

let contexto: AudioContext | null = null;
// master: tudo o que o app toca, no volume geral — é a referência do mix-minus.
// vozes: só os outros (vozes e transmissões), antes do master. Ficar surdo
// cala as vozes, não o app inteiro: o aviso de "fiquei surdo" ainda se ouve.
let master: GainNode | null = null;
let vozes: GainNode | null = null;
const saidas = new Map<string, SaidaDeParticipante>();
// Elementos <audio>/<video> do chat. Um elemento só pode ter uma fonte Web
// Audio criada na vida; o WeakMap deixa desmontar e montar de novo sem erro.
const midiasDoChat = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
// Guardado à parte porque o volume pode ser ajustado antes de existir contexto:
// ele só nasce quando há som de verdade para tocar.
let volumeDesejado = 1;
let surdoDesejado = false;
/** deviceId da saída; vazio é o padrão do sistema. */
let saidaDesejada = "";

/** setSinkId ainda não está em todas as definições de tipo do DOM. */
type ComSaida = { setSinkId?: (id: string) => Promise<void> };

/**
 * O contexto nasce no primeiro som, nunca na abertura do app.
 *
 * A taxa de amostragem fica travada no momento da criação, com o dispositivo
 * que estiver ativo. Criar cedo demais — antes de a pessoa dar permissão ou
 * escolher o fone — prende o app na taxa do dispositivo errado, e tudo o que
 * passa por aqui sai reamostrado.
 */
export function obterContexto(): AudioContext | null {
  if (!contexto) {
    try {
      contexto = new AudioContext();
      master = contexto.createGain();
      master.gain.value = Math.min(volumeDesejado, AUDIO.volumeMaximo);
      master.connect(contexto.destination);
      vozes = contexto.createGain();
      vozes.gain.value = surdoDesejado ? 0 : 1;
      vozes.connect(master);
      // Piso inaudível (~-180 dBFS) direto no destino, fora do master para o
      // medidor da proteção não o ver. Depois de 30 s de zeros exatos — surdo,
      // ou ninguém falando — o Chromium troca a saída real por uma movida a
      // timer, que perde ciclos; o som da tela, processado neste contexto,
      // chega picotado a quem assiste.
      const piso = contexto.createConstantSource();
      piso.offset.value = 1e-9;
      piso.connect(contexto.destination);
      piso.start();
      if (saidaDesejada) void aplicarSaida(saidaDesejada);
    } catch (erro) {
      console.warn("Sem Web Audio; volumes ficam limitados:", erro);
      contexto = null;
    }
  }
  if (contexto?.state === "suspended") void contexto.resume().catch(() => {});
  return contexto;
}

export const obterMaster = (): GainNode | null => (obterContexto(), master);
/** Onde entram as vozes e transmissões dos outros — o que a surdez cala. */
export const obterVozes = (): GainNode | null => (obterContexto(), vozes);

/** O que o contexto está usando de verdade, para o diagnóstico da interface. */
export const dadosDoContexto = () =>
  contexto
    ? { taxa: contexto.sampleRate, estado: contexto.state }
    : null;

const chave = (peerId: string, tipo: TipoDeCanal): string => `${peerId}:${tipo}`;

/**
 * Liga uma track remota ao grafo. O elemento de áudio continua existindo mesmo
 * quando o som sai pelo Web Audio: o Chromium só mantém a track remota fluindo
 * se ela estiver anexada a um.
 */
export function conectarAudioRemoto(
  peerId: string,
  track: MediaStreamTrack,
  tipo: TipoDeCanal,
  aoFalharReproducao: () => void,
): void {
  const ctx = obterContexto();
  const stream = new MediaStream([track]);
  let saida = saidas.get(chave(peerId, tipo));

  if (!saida) {
    const elemento = document.createElement("audio");
    elemento.dataset.peer = peerId;
    elemento.dataset.tipo = tipo;
    elemento.autoplay = true;
    document.body.append(elemento);
    saida = {
      elemento,
      ganho: null,
      fonte: null,
      tipo,
      medidor: null,
      amostras: null,
    };
    saidas.set(chave(peerId, tipo), saida);
  }

  saida.elemento.srcObject = stream;
  if (ctx && vozes) {
    try {
      saida.fonte?.disconnect();
      saida.fonte = ctx.createMediaStreamSource(stream);
      saida.ganho ??= ctx.createGain();
      saida.fonte.connect(saida.ganho).connect(vozes);
      if (tipo === "voz") {
        saida.medidor ??= ctx.createAnalyser();
        saida.medidor.fftSize = 1024;
        saida.amostras ??= new Float32Array(
          new ArrayBuffer(saida.medidor.fftSize * 4),
        );
        saida.fonte.connect(saida.medidor);
      }
      saida.elemento.muted = true;
    } catch (erro) {
      console.warn("Reprodução pelo elemento de áudio:", erro);
      saida.ganho = null;
      saida.elemento.muted = false;
      if (saidaDesejada)
        void (saida.elemento as ComSaida).setSinkId?.(saidaDesejada).catch(() => {});
    }
  }
  void saida.elemento.play().catch(aoFalharReproducao);
}

export function aplicarVolume(
  peerId: string,
  tipo: TipoDeCanal,
  valor: number,
): void {
  const saida = saidas.get(chave(peerId, tipo));
  if (!saida) return;
  if (saida.ganho) saida.ganho.gain.value = valor;
  // Sem Web Audio o elemento não passa de 100%.
  else saida.elemento.volume = Math.min(1, valor);
}

export function definirVolumeGeral(valor: number, surdo: boolean): void {
  volumeDesejado = valor;
  surdoDesejado = surdo;
  // Sem contexto ainda não há o que ajustar; o valor fica guardado para quando
  // ele nascer, e assim mexer no volume não força a criação cedo demais.
  if (!contexto || !master || !vozes) return;
  master.gain.value = Math.min(valor, AUDIO.volumeMaximo);
  vozes.gain.value = surdo ? 0 : 1;
  // Sem Web Audio, o silêncio tem que ir no próprio elemento.
  for (const saida of saidas.values())
    if (!saida.ganho) saida.elemento.muted = surdo;
}

async function aplicarSaida(id: string): Promise<boolean> {
  try {
    await (contexto as ComSaida | null)?.setSinkId?.(id);
    // Sem Web Audio, cada elemento toca por conta própria.
    await Promise.all(
      [...saidas.values()]
        .filter((saida) => !saida.ganho)
        .map((saida) => (saida.elemento as ComSaida).setSinkId?.(id)),
    );
    return true;
  } catch (erro) {
    // O dispositivo sumiu (fone desplugado, id de outra máquina): o som não
    // pode simplesmente parar, então volta para o padrão do sistema.
    console.warn("Saída de som indisponível; usando a padrão:", erro);
    saidaDesejada = "";
    if (id) await aplicarSaida("");
    return false;
  }
}

/**
 * Para onde vai todo o som do app — vozes, transmissões e avisos passam pelo
 * mesmo contexto. Escolhida antes de o contexto existir, vale quando ele
 * nascer. Devolve false se o dispositivo não existe e o padrão assumiu.
 */
export async function definirSaida(id: string): Promise<boolean> {
  saidaDesejada = id;
  if (!contexto) return true;
  return aplicarSaida(id);
}

/**
 * Áudio e vídeo enviados pelo chat entram no mesmo grafo das vozes da sala:
 * respeitam a saída escolhida, o volume geral e a surdez. Antes cada player
 * tocava direto no dispositivo padrão e podia avançar sem produzir som no
 * fone que a pessoa tinha escolhido para o Vértice.
 */
export function conectarMidiaDoChat(elemento: HTMLMediaElement): () => void {
  const ctx = obterContexto();
  const destino = obterVozes();
  if (!ctx || !destino) return () => {};
  try {
    let fonte = midiasDoChat.get(elemento);
    if (!fonte) {
      fonte = ctx.createMediaElementSource(elemento);
      midiasDoChat.set(elemento, fonte);
    }
    // Ao criar MediaElementAudioSourceNode, o navegador já redireciona a
    // saída do elemento para o grafo. Não mutar: em alguns Chromiums `muted`
    // também silencia o sinal que entra no nó, e o player avança sem som.
    fonte.connect(destino);
    return () => {
      try {
        fonte.disconnect(destino);
      } catch {
        /* já desconectada */
      }
    };
  } catch (erro) {
    // Se o navegador recusar a fonte (elemento vindo de outra árvore, por
    // exemplo), deixa tocar direto em vez de ficar silencioso.
    console.warn("Mídia do chat fora do grafo:", erro);
    elemento.muted = false;
    return () => {};
  }
}

export function removerParticipante(peerId: string): void {
  for (const tipo of ["voz", "transmissao"] as const) {
    const saida = saidas.get(chave(peerId, tipo));
    if (!saida) continue;
    saida.fonte?.disconnect();
    saida.ganho?.disconnect();
    saida.medidor?.disconnect();
    saida.elemento.srcObject = null;
    saida.elemento.remove();
    saidas.delete(chave(peerId, tipo));
  }
}

/** Nível da voz que chega de alguém, de 0 a 1. Zero quando não há canal. */
export function nivelDaVozDe(peerId: string): number {
  const saida = saidas.get(chave(peerId, "voz"));
  if (!saida?.medidor || !saida.amostras) return 0;
  saida.medidor.getFloatTimeDomainData(saida.amostras);
  let pico = 0;
  for (const valor of saida.amostras) pico = Math.max(pico, Math.abs(valor));
  return pico;
}

export const temCanalDeTransmissao = (peerId: string): boolean =>
  saidas.has(chave(peerId, "transmissao"));

export const canaisAtivos = (): string[] => [...saidas.keys()];

export function liberarReproducao(): void {
  if (contexto?.state === "suspended") void contexto.resume().catch(() => {});
  for (const saida of saidas.values())
    void saida.elemento.play().catch(() => {});
}

/** Só para os roteiros de teste: o mapa vivo das saídas, chaveado
 *  `peerId:tipo`. Nada no app lê daqui. */
export const saidasDeReproducao = (): ReadonlyMap<string, SaidaDeParticipante> =>
  saidas;
