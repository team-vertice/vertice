/**
 * Who appears on the broadcast stage.
 *
 * The rule exists separately because the reason for it is not obvious: a video track
 * remote is MUDA when the encoder pauses, and it pauses whenever the screen
 * shared is stopped. Removing the panel at this point causes the transmission
 * disappear and return alone — the "blink". The last frame should remain there.
 *
 * So "change" only prevents the panel from NASCER; never knocks him down.
 */
export interface CandidatoAoPalco {
  id: string;
  /**
 * What the person announced: it is the presence that commands, not the track.
 */
  compartilhando: boolean;
  track: { readyState: string; muted: boolean } | null | undefined;
}

export function quemMostrarNoPalco(
  candidatos: readonly CandidatoAoPalco[],
  jaNoPalco: readonly string[],
): string[] {
  const presentes = new Set(jaNoPalco);
  return candidatos
    .filter(({ id, compartilhando, track }) => {
      if (!compartilhando) return false;
      if (!track || track.readyState === "ended") return false;
      if (track.muted && !presentes.has(id)) return false;
      return true;
    })
    .map(({ id }) => id);
}
