/**
 * Who appears on the broadcast stage.
 *
 * The rule exists separately because the reason for it is not obvious: a remote video
 * track is MUTED when the encoder pauses, and it pauses whenever the shared
 * screen is stopped. Removing the panel at this point makes the transmission
 * disappear and come back alone — the "blink". The last frame should remain there.
 *
 * So "change" only prevents the panel from BEING BORN; it never knocks it down.
 */
export interface StageCandidate {
  id: string;
  /**
   * What the person announced: presence commands, not the track.
   */
  sharing: boolean;
  track: { readyState: string; muted: boolean } | null | undefined;
}

export function whoToShowOnStage(
  candidates: readonly StageCandidate[],
  alreadyOnStage: readonly string[],
): string[] {
  const present = new Set(alreadyOnStage);
  return candidates
    .filter(({ id, sharing, track }) => {
      if (!sharing) return false;
      if (!track || track.readyState === "ended") return false;
      if (track.muted && !present.has(id)) return false;
      return true;
    })
    .map(({ id }) => id);
}
