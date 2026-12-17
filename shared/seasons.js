/**
 * Seasonal brand decorations. The dates are local-time, inclusive, and may
 * cross the end of the year. Add a new entry here with its art file and
 * placement; the app and native icons pick it up automatically.
 *
 * `overlay` positions the standalone SVG over the app mark (percentages of the
 * mark box). `composition` is the same art in the 1200×1300 canvas used to
 * rasterize the native tray/window/favicon icons.
 */
export const SEASONS = [
  {
    id: "santa",
    decoration: "santa-hat",
    file: "seasonal/santa-hat.svg",
    overlay: {
      left: "46.05%",
      top: "-24.71%",
      width: "76.8%",
      transformOrigin: "37.69% 95.02%",
      rotate: 32,
    },
    composition: {
      viewBox: "0 250 1200 1200",
      crop: { x: 0, y: 250, size: 1200 },
      logo: { x: 190, y: 440, size: 820 },
      hat: {
        transform:
          "translate(805 622) rotate(32) scale(0.95 0.95) translate(-250 -405)",
        width: 663.3652,
        height: 426.2248,
        viewBox: "246.1706 297.8229 663.3652 426.2248",
      },
    },
    from: { month: 12, day: 1 },
    to: { month: 12, day: 31 },
  },
];

function monthDay(date) {
  return (date.getMonth() + 1) * 100 + date.getDate();
}

/** Whether `date` falls inside the season's inclusive local-time window. */
export function isSeasonActive(season, date = new Date()) {
  if (!season?.from || !season?.to) return false;
  const value = monthDay(date);
  const start = season.from.month * 100 + season.from.day;
  const end = season.to.month * 100 + season.to.day;
  return start <= end
    ? value >= start && value <= end
    : value >= start || value <= end;
}

/** The first season matching `date`, or null. */
export function activeSeason(date = new Date()) {
  return SEASONS.find((season) => isSeasonActive(season, date)) ?? null;
}

/** Looks up a season by its stable id. */
export function seasonById(id) {
  return SEASONS.find((season) => season.id === id) ?? null;
}
