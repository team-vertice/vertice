// Proteção contra retorno de áudio.
//
// Quando a captura do som do sistema inclui o que o próprio app está tocando
// (Windows, e Linux sem pw-link), a voz de quem assiste volta para ele. Duas
// camadas resolvem: o mix-minus subtrai nosso sinal do capturado, e um portão
// entra como reserva quando o cancelamento não está confiável.
//
// O medidor escuta a SAÍDA do app — exatamente o sinal que vaza para o
// loopback. Medir cada participante em separado não funciona: uma segunda fonte
// Web Audio para a mesma track remota devolve silêncio no Chromium, e o portão
// ficava aberto para sempre.
import { AUDIO } from "@/config";
import { obterContexto, obterMaster } from "./grafo";

export interface RelatorioDoCancelador {
  confiavel: boolean;
  ganho: number;
  atraso_ms: number;
  reducao_dB: number;
}

interface Estado {
  no: AudioWorkletNode | null;
  juntador: ChannelMergerNode | null;
  ganho: GainNode | null;
  analisador: AnalyserNode | null;
  buffer: Float32Array<ArrayBuffer> | null;
  relogio: number | null;
  ultimoSom: number;
  relatorio: RelatorioDoCancelador | null;
  ativo: boolean;
}

const estado: Estado = {
  no: null,
  juntador: null,
  ganho: null,
  analisador: null,
  buffer: null,
  relogio: null,
  ultimoSom: 0,
  relatorio: null,
  ativo: false,
};

let workletCarregado = false;

export const relatorioDoCancelador = (): RelatorioDoCancelador | null =>
  estado.relatorio;
export const cancelamentoAtivo = (): boolean => estado.ativo;
export const ganhoDoPortao = (): number | null =>
  estado.ganho?.gain.value ?? null;

/** Tenta o mix-minus; devolve null se não der, para o portão assumir sozinho. */
export async function iniciarCancelamento(
  capturado: MediaStream,
): Promise<MediaStream | null> {
  const contexto = obterContexto();
  const master = obterMaster();
  if (!contexto?.audioWorklet || !master) return null;

  try {
    if (!workletCarregado) {
      await contexto.audioWorklet.addModule("mix-minus.js");
      workletCarregado = true;
    }
    const no = new AudioWorkletNode(contexto, "mix-minus", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 4,
      channelCountMode: "explicit",
      channelInterpretation: "discrete",
    });
    const destino = contexto.createMediaStreamDestination();

    // Canais 0 e 1: o que foi capturado. Canais 2 e 3: o que estamos tocando.
    // Duas entradas separadas não chegavam a entregar a referência.
    const juntador = contexto.createChannelMerger(4);
    const separaCaptura = contexto.createChannelSplitter(2);
    const separaReferencia = contexto.createChannelSplitter(2);
    contexto.createMediaStreamSource(capturado).connect(separaCaptura);
    master.connect(separaReferencia);
    separaCaptura.connect(juntador, 0, 0);
    separaCaptura.connect(juntador, 1, 1);
    separaReferencia.connect(juntador, 0, 2);
    separaReferencia.connect(juntador, 1, 3);
    juntador.connect(no);
    no.connect(destino);

    no.port.onmessage = ({ data }) => {
      estado.relatorio = data as RelatorioDoCancelador;
    };
    estado.no = no;
    estado.juntador = juntador;
    estado.ativo = true;
    return destino.stream;
  } catch (erro) {
    console.warn("Mix-minus indisponível:", erro);
    return null;
  }
}

/** Portão: última linha de defesa, sobre o sinal que sai para os outros. */
export function iniciarPortao(fluxo: MediaStream): MediaStream {
  const contexto = obterContexto();
  const master = obterMaster();
  if (!contexto || !master) return fluxo;

  try {
    estado.ganho = contexto.createGain();
    const destino = contexto.createMediaStreamDestination();
    contexto.createMediaStreamSource(fluxo).connect(estado.ganho).connect(destino);

    estado.analisador = contexto.createAnalyser();
    estado.analisador.fftSize = 512;
    estado.buffer = new Float32Array(
      new ArrayBuffer(estado.analisador.fftSize * 4),
    );
    master.connect(estado.analisador);

    if (estado.relogio) clearInterval(estado.relogio);
    estado.relogio = window.setInterval(atualizarPortao, 90);
    return destino.stream;
  } catch (erro) {
    console.warn("Sem proteção contra eco:", erro);
    encerrarProtecao();
    return fluxo;
  }
}

function atualizarPortao(): void {
  const contexto = obterContexto();
  if (!estado.ganho || !estado.analisador || !estado.buffer || !contexto) return;

  estado.analisador.getFloatTimeDomainData(estado.buffer);
  let pico = 0;
  for (const valor of estado.buffer) pico = Math.max(pico, Math.abs(valor));

  const emitindo = pico > AUDIO.limiarDeEmissao;
  if (emitindo) estado.ultimoSom = performance.now();
  const segurando = performance.now() - estado.ultimoSom < AUDIO.esperaDoPortao;
  const agindo = emitindo || segurando;

  // Só a redução MEDIDA dispensa o portão.
  //
  // "confiavel" diz apenas que o estimador aceitou um ganho várias vezes
  // seguidas — não que tenha subtraído alguma coisa. Confiar nele deixou o
  // portão aberto com reducao_dB = 0, ou seja, sem cancelamento nenhum, e o
  // retorno voltou. Quem prova que o próprio som saiu do sinal é a energia que
  // entrou contra a que saiu.
  const cancelandoBem =
    estado.ativo &&
    Boolean(estado.relatorio?.confiavel) &&
    (estado.relatorio?.reducao_dB ?? 0) >= AUDIO.reducaoQueDispensaOPortao;
  const alvo = agindo && !cancelandoBem ? 0 : 1;
  estado.ganho.gain.setTargetAtTime(
    alvo,
    contexto.currentTime,
    // Fecha depressa (o eco não espera) e reabre devagar, para a volta do som
    // não soar como um solavanco.
    alvo === 0 ? 0.01 : 0.2,
  );
}

export function encerrarProtecao(): void {
  const master = obterMaster();
  if (estado.relogio) clearInterval(estado.relogio);
  estado.relogio = null;
  if (estado.analisador && master) {
    try {
      master.disconnect(estado.analisador);
    } catch {
      /* já desconectado */
    }
  }
  if (estado.juntador && master) {
    try {
      master.disconnect(estado.juntador);
    } catch {
      /* já desconectado */
    }
    estado.juntador.disconnect();
  }
  estado.no?.disconnect();
  estado.no = null;
  estado.juntador = null;
  estado.analisador = null;
  estado.buffer = null;
  estado.ganho = null;
  estado.relatorio = null;
  estado.ativo = false;
}
