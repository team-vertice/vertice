import { describe, expect, it } from "vitest";
import { resolvePalette } from "@/stores/theme";
import type { ThemePalette } from "@/types/theme";
import { BUILTIN_THEMES, DEFAULT_PALETTE } from "./presets";

const PALETTE_KEYS: Array<keyof ThemePalette> = [
  "accent",
  "canvas",
  "panel",
  "panelSoft",
  "ink",
  "inkLight",
  "muted",
  "danger",
  "warning",
  "online",
  "away",
  "busy",
  "offline",
  "avatarA",
  "avatarB",
  "avatarC",
  "avatarD",
  "bot",
  "mention",
  "link",
  "commandPrefix",
  "commandName",
  "attachment",
  "preview",
];

describe("built-in theme palettes", () => {
  it("define every color used by the interface", () => {
    for (const theme of BUILTIN_THEMES) {
      for (const key of PALETTE_KEYS) {
        expect(theme.palette?.[key], `${theme.id}: ${key}`).toMatch(
          /^#[0-9a-f]{6}$/i,
        );
      }
    }
  });

  it("resolve semantic colors from the theme instead of the global fallback", () => {
    const aurora = BUILTIN_THEMES.find((theme) => theme.id === "preset-aurora")!;
    const palette = resolvePalette(aurora.palette);
    expect(palette.online).toBe("#4ade80");
    expect(palette.avatarA).toBe("#8b6cff");
    expect(palette.commandName).toBe("#f6c177");
    expect(palette.link).toBe("#93c5fd");

    const midnight = BUILTIN_THEMES.find(
      (theme) => theme.id === "preset-midnight",
    )!;
    const midnightPalette = resolvePalette(midnight.palette);
    expect(midnightPalette.avatarD).toBe("#a371f7");
    expect(midnightPalette.bot).toBe("#79c0ff");
  });

  it("keeps the default palette complete", () => {
    for (const key of PALETTE_KEYS)
      expect(DEFAULT_PALETTE[key], key).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
