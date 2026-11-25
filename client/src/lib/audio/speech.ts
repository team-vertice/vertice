// Who is speaking now.
//
// Detection is local: the level of each voice is measured in the voice graph itself.
// playback, and that of the person in the microphone meter. None of this travels through
// network — announcing "I'm speaking" with every syllable would cost traffic and reach
// delayed, while the audio that decides is already here.
import { AUDIO } from "@/config";
import { voiceLevelOf } from "./graph";
import { appliedChain, microphoneLevel } from "./microphone";

/**
 * Last moment in which each one passed the threshold.
 */
const ultimoSom = new Map<string, number>();

/**
 * Identifier of the person in this measurement.
 */
export const SELF = "eu";

/**
 * Who has passed the threshold now, or has passed recently. Waiting avoids the mark
 * flashing between syllables of the same sentence.
 */
export function whoIsSpeaking(
  idsRemotos: readonly string[],
  microfoneAberto: boolean,
): Set<string> {
  const now = performance.now();
  const speaking = new Set<string>();

  const avaliar = (id: string, level: number) => {
    if (level >= AUDIO.speechThreshold) ultimoSom.set(id, now);
    const desde = ultimoSom.get(id);
    if (desde !== undefined && now - desde < AUDIO.speechHold)
      speaking.add(id);
  };

  // With the microphone closed there is nothing to announce, no remains from before. And the
  // gate of sensitivity comes into play: if it is closed, no one is
  // listening, no matter how much the meter indicates sound.
  if (microfoneAberto) {
    const portao = appliedChain().portao ?? 1;
    avaliar(SELF, microphoneLevel() * portao);
  } else ultimoSom.delete(SELF);

  for (const id of idsRemotos) avaliar(id, voiceLevelOf(id));

  // Whoever left the room does not need to continue occupying memory.
  for (const id of ultimoSom.keys())
    if (id !== SELF && !idsRemotos.includes(id)) ultimoSom.delete(id);

  return speaking;
}

export function forgetSpeaker(): void {
  ultimoSom.clear();
}
