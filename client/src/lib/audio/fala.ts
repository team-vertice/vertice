// Who is speaking now.
//
// Detection is local: the level of each voice is measured in the voice graph itself.
// playback, and that of the person in the microphone meter. None of this travels through
// network — announcing "I'm speaking" with every syllable would cost traffic and reach
// delayed, while the audio that decides is already here.
import { AUDIO } from "@/config";
import { nivelDaVozDe } from "./grafo";
import { cadeiaAplicada, nivelDoMicrofone } from "./microfone";

/**
 * Last moment in which each one passed the threshold.
 */
const ultimoSom = new Map<string, number>();

/**
 * Identifier of the person in this measurement.
 */
export const EU = "eu";

/**
 * Who has passed the threshold now, or has passed recently. Waiting avoids the mark
 * flashing between syllables of the same sentence.
 */
export function quemEstaFalando(
  idsRemotos: readonly string[],
  microfoneAberto: boolean,
): Set<string> {
  const agora = performance.now();
  const falando = new Set<string>();

  const avaliar = (id: string, nivel: number) => {
    if (nivel >= AUDIO.limiarDeFala) ultimoSom.set(id, agora);
    const desde = ultimoSom.get(id);
    if (desde !== undefined && agora - desde < AUDIO.esperaDaFala)
      falando.add(id);
  };

  // With the microphone closed there is nothing to announce, no remains from before. And the
  // gate of sensitivity comes into play: if it is closed, no one is
  // listening, no matter how much the meter indicates sound.
  if (microfoneAberto) {
    const portao = cadeiaAplicada().portao ?? 1;
    avaliar(EU, nivelDoMicrofone() * portao);
  } else ultimoSom.delete(EU);

  for (const id of idsRemotos) avaliar(id, nivelDaVozDe(id));

  // Whoever left the room does not need to continue occupying memory.
  for (const id of ultimoSom.keys())
    if (id !== EU && !idsRemotos.includes(id)) ultimoSom.delete(id);

  return falando;
}

export function esquecerQuemFalava(): void {
  ultimoSom.clear();
}
