import type { SoundPack, SoundSlot, SoundSource } from "@/types/theme";

let activePack: SoundPack | null = null;
let overrides: Partial<Record<SoundSlot, SoundSource>> = {};

export function setActiveSoundPack(
  pack: SoundPack | null,
  nextOverrides: Partial<Record<SoundSlot, SoundSource>> = {},
): void {
  activePack = pack;
  overrides = nextOverrides;
}

export function activeSoundPack(): SoundPack | null {
  return activePack;
}

export function sourceForSlot(slot: SoundSlot): SoundSource | null {
  return overrides[slot] ?? activePack?.slots[slot] ?? null;
}
