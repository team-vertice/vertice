export interface SeasonDate {
  /** 1 = January, 12 = December. */
  month: number;
  day: number;
}

export interface SeasonOverlay {
  left: string;
  top: string;
  width: string;
  transformOrigin: string;
  rotate: number;
}

export interface SeasonComposition {
  viewBox: string;
  crop: { x: number; y: number; size: number };
  logo: { x: number; y: number; size: number };
  hat: {
    transform: string;
    width: number;
    height: number;
    viewBox: string;
  };
}

export interface Season {
  id: string;
  /** Art key (stable name of the decoration). */
  decoration: string;
  /** File under client/public. */
  file: string;
  overlay: SeasonOverlay;
  composition: SeasonComposition;
  from: SeasonDate;
  to: SeasonDate;
}

export const SEASONS: Season[];
export function isSeasonActive(
  season: Pick<Season, "from" | "to">,
  date?: Date,
): boolean;
export function activeSeason(date?: Date): Season | null;
export function seasonById(id: string): Season | null;
