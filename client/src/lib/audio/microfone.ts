// Microfone: captura, ganho de saída e portão de sensibilidade.
//
// O ganho é aplicado depois da captura, então mexer no controle vale na hora,
// sem renegociar nada. O portão fica depois do ganho: o nível que o medidor
// mostra é o mesmo que decide abrir ou fechar.
import { AUDIO } from "@/config";
import type { PreferenciasDoMicrofone } from "@/types/domain";
import { obterContexto } from "./grafo";

interface Cadeia {
  ganho: GainNode;
  portao: GainNode;
  analisador: AnalyserNode;
  buffer: Float32Array<ArrayBuffer>;
  destino: MediaStreamAudioDestinationNode;
}

let cadeia: Cadeia | null = null;
let relogio: number | null = null;
let ultimoSom = 0;
let nivelAtual = 0;
let limiar = 0;

export const nivelDoMicrofone = (): number => nivelAtual;

export function definirSensibilidade(valor: number): void {
  limiar = valor;
  if (cadeia && valor <= 0) cadeia.portao.gain.value = 1;
}

export function definirGanho(valor: number): void {
  if (cadeia) cadeia.ganho.gain.value = valor;
}

/** Monta a cadeia e devolve o stream que deve ser enviado aos participantes. */
export function processar(
  bruto: MediaStream,
  ganhoInicial: number,
  sensibilidade: number,
): MediaStream {
  const contexto = obterContexto();
  limiar = sensibilidade;
  if (!contexto) return bruto;

  try {
    const fonte = contexto.createMediaStreamSource(bruto);
    const ganho = contexto.createGain();
    ganho.gain.value = ganhoInicial;
    const portao = contexto.createGain();
    portao.gain.value = sensibilidade > 0 ? 0 : 1;
    const analisador = contexto.createAnalyser();
    analisador.fftSize = 1024;
    const destino = contexto.createMediaStreamDestination();

    fonte.connect(ganho);
    ganho.connect(analisador);
    ganho.connect(portao).connect(destino);

    cadeia = {
      ganho,
      portao,
      analisador,
      buffer: new Float32Array(new ArrayBuffer(analisador.fftSize * 4)),
      destino,
    };
    if (relogio) clearInterval(relogio);
    relogio = window.setInterval(atualizarPortao, 60);
    return destino.stream;
  } catch (erro) {
    console.warn("Microfone sem ajuste de ganho:", erro);
    cadeia = null;
    return bruto;
  }
}

function atualizarPortao(): void {
  const contexto = obterContexto();
  if (!cadeia || !contexto) return;
  cadeia.analisador.getFloatTimeDomainData(cadeia.buffer);
  let pico = 0;
  for (const valor of cadeia.buffer) pico = Math.max(pico, Math.abs(valor));
  nivelAtual = pico;

  if (limiar <= 0) {
    cadeia.portao.gain.value = 1;
    return;
  }
  if (pico >= limiar) ultimoSom = performance.now();
  // Abre rápido para não cortar o começo da fala; fecha devagar para não
  // picotar entre sílabas.
  const aberto =
    performance.now() - ultimoSom < AUDIO.esperaDoPortaoDoMicrofone;
  cadeia.portao.gain.setTargetAtTime(
    aberto ? 1 : 0,
    contexto.currentTime,
    aberto ? 0.01 : 0.12,
  );
}

export function encerrar(): void {
  if (relogio) clearInterval(relogio);
  relogio = null;
  cadeia = null;
  nivelAtual = 0;
}

/**
 * Troca o processamento (ruído, eco, ganho automático). O navegador às vezes
 * aceita a mudança e não aplica, e uma captura nova com a antiga ainda aberta
 * herda a fonte já configurada — por isso a antiga fecha primeiro.
 */
export async function aplicarPreferencias(
  atual: MediaStream | null,
  preferencias: PreferenciasDoMicrofone,
): Promise<MediaStream | null> {
  const track = atual?.getAudioTracks()[0];
  if (!track) return null;

  try {
    await track.applyConstraints({ ...preferencias, channelCount: 1 });
    const aplicado = track.getSettings() as Record<string, unknown>;
    const valeu = Object.entries(preferencias).every(
      ([campo, valor]) =>
        aplicado[campo] === undefined || aplicado[campo] === valor,
    );
    if (valeu) return atual;
    console.warn("Ajuste não aceito na track; recapturando o microfone.");
  } catch (erro) {
    console.warn("Recapturando o microfone para trocar o processamento:", erro);
  }

  atual?.getTracks().forEach((item) => item.stop());
  encerrar();
  return navigator.mediaDevices.getUserMedia({
    audio: { ...preferencias, channelCount: 1 },
  });
}

/** Valores aplicados na cadeia, para os roteiros de teste conferirem o efeito
 *  real dos controles — e não só o que a store guardou. */
export const cadeiaAplicada = () => ({
  ganho: cadeia?.ganho.gain.value ?? null,
  portao: cadeia?.portao.gain.value ?? null,
  limiar,
});
