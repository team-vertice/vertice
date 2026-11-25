// Who is speaking now.
//
// Detection is local: the level of each voice is measured in the voice graph itself
// playback, and that of the person in the microphone meter. None of this travels through
// the network — announcing "I'm speaking" with every syllable would cost traffic and arrive
// delayed, while the audio that decides is already here.
import { AUDIO } from "@/config";
import { voiceLevelOf } from "./graph";
import { appliedChain, microphoneLevel } from "./microphone";

/**
 * Last moment in which each one passed the threshold.
 */
const lastSound = new Map<string, number>();

/**
 * Identifier of the person in this measurement.
 */
export const SELF = "self";

/**
 * Who has passed the threshold now, or has passed recently. Waiting avoids the mark
 * flashing between syllables of the same sentence.
 */
export function whoIsSpeaking(
  remoteIds: readonly string[],
  microphoneOpen: boolean,
): Set<string> {
  const now = performance.now();
  const speaking = new Set<string>();

  const evaluate = (id: string, level: number) => {
    if (level >= AUDIO.speechThreshold) lastSound.set(id, now);
    const since = lastSound.get(id);
    if (since !== undefined && now - since < AUDIO.speechHold)
      speaking.add(id);
  };

  // With the microphone closed there is nothing to announce, no remains from before. And the
  // sensitivity gate comes into play: if it is closed, no one is
  // listening, no matter how much the meter indicates sound.
  if (microphoneOpen) {
    const gate = appliedChain().portao ?? 1;
    evaluate(SELF, microphoneLevel() * gate);
  } else lastSound.delete(SELF);

  for (const id of remoteIds) evaluate(id, voiceLevelOf(id));

  // Whoever left the room does not need to continue occupying memory.
  for (const id of lastSound.keys())
    if (id !== SELF && !remoteIds.includes(id)) lastSound.delete(id);

  return speaking;
}

export function forgetSpeaker(): void {
  lastSound.clear();
}
