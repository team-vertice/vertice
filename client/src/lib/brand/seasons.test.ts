import { describe, expect, it } from "vitest";
import {
  activeSeason,
  isSeasonActive,
  seasonById,
} from "@shared/seasons.js";

describe("seasonal brand", () => {
  it("activates the Santa hat throughout December", () => {
    expect(activeSeason(new Date(2026, 11, 1, 0, 0))?.id).toBe("santa");
    expect(activeSeason(new Date(2026, 11, 31, 23, 59))?.id).toBe("santa");
    expect(activeSeason(new Date(2027, 11, 15, 12, 0))?.id).toBe("santa");
  });

  it("does not activate before or after December", () => {
    expect(activeSeason(new Date(2026, 10, 30, 23, 59))).toBeNull();
    expect(activeSeason(new Date(2027, 0, 1, 0, 0))).toBeNull();
    expect(activeSeason(new Date(2026, 5, 15, 12, 0))).toBeNull();
  });

  it("supports windows that cross the year boundary", () => {
    const newYear = {
      id: "new-year",
      decoration: "new-year",
      from: { month: 12, day: 28 },
      to: { month: 1, day: 3 },
    };
    expect(isSeasonActive(newYear, new Date(2026, 11, 30))).toBe(true);
    expect(isSeasonActive(newYear, new Date(2027, 0, 2))).toBe(true);
    expect(isSeasonActive(newYear, new Date(2027, 0, 4))).toBe(false);
  });

  it("keeps the stable id lookup", () => {
    expect(seasonById("santa")?.decoration).toBe("santa-hat");
    expect(seasonById("unknown")).toBeNull();
  });
});
