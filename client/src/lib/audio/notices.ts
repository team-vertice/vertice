// Audible notices. They use the conversation graph's master, so they follow
// the general volume and never leak into the transmission. A theme may provide
// a sound pack; anything missing falls back to the bundled files.
import { AUDIO } from "@/config";
import type { SoundNotice } from "@/types/domain";
import type { SoundSlot, SoundSource } from "@/types/theme";
import { themeAssetUrl } from "@/lib/theme/local-library";
import { absoluteThemeUrl } from "@/lib/theme/url";
import { getContext, getMaster } from "./graph";
import { sourceForSlot } from "./sound-packs";

const BUILTIN_FILES: Record<SoundSlot, string> = {
  join: "connect.wav",
  move: "move.mp3",
  leave: "disconnect.wav",
  micOn: "unmute.mp3",
  micOff: "mute.mp3",
  deafenOn: "daefen.mp3",
  deafenOff: "undaefen.mp3",
  screen: "share-screen.mp3",
  shake: "shaking.mp3",
  notification: "notification.mp3",
};

const cache = new Map<string, AudioBuffer | null>();
let gain: GainNode | null = null;

export function slotForNotice(
  event: SoundNotice,
  on = false,
): SoundSlot {
  switch (event) {
    case "joined":
      return "join";
    case "moved":
      return "move";
    case "left":
      return "leave";
    case "microphone":
      return on ? "micOn" : "micOff";
    case "deafened":
      return on ? "deafenOff" : "deafenOn";
    case "screen":
      return "screen";
    case "shake":
      return "shake";
    case "notification":
      return "notification";
  }
}

function builtinSource(slot: SoundSlot): SoundSource {
  return { kind: "builtin", file: BUILTIN_FILES[slot] };
}

async function sourceUrl(source: SoundSource): Promise<string | null> {
  if (source.kind === "builtin") return `assets/sounds/${source.file}`;
  if (source.kind === "url") return absoluteThemeUrl(source.url);
  return themeAssetUrl(source.assetId);
}

async function load(source: SoundSource): Promise<AudioBuffer | null> {
  const url = await sourceUrl(source);
  if (!url) return null;
  const cached = cache.get(url);
  if (cached !== undefined) return cached;

  const context = getContext();
  if (!context) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    cache.set(url, buffer);
    return buffer;
  } catch (failure) {
    console.warn(`Sound notice ${url} unavailable:`, (failure as Error).message);
    cache.set(url, null);
    return null;
  }
}

async function bufferForSlot(
  slot: SoundSlot,
  source?: SoundSource | null,
): Promise<AudioBuffer | null> {
  const selected = source ?? sourceForSlot(slot);
  if (selected) {
    const buffer = await load(selected);
    if (buffer) return buffer;
  }
  return load(builtinSource(slot));
}

function play(buffer: AudioBuffer): void {
  const context = getContext();
  const master = getMaster();
  if (!context || !master) return;
  try {
    gain ??= context.createGain();
    gain.gain.value = AUDIO.noticeGain;
    gain.connect(master);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.start();
  } catch (failure) {
    console.warn("Could not play the sound notice:", failure);
  }
}

export async function playNotice(
  event: SoundNotice,
  active: boolean,
  on = false,
): Promise<void> {
  if (!active) return;
  if (!getContext() || !getMaster()) return;
  const buffer = await bufferForSlot(slotForNotice(event, on));
  if (buffer) play(buffer);
}

/** Play one slot from the theme editor, even when notices are disabled. */
export async function previewSound(
  slot: SoundSlot,
  source?: SoundSource | null,
): Promise<void> {
  if (!getContext() || !getMaster()) return;
  const buffer = await bufferForSlot(slot, source);
  if (buffer) play(buffer);
}

/** Theme changes must decode the new files, not reuse the previous ones. */
export function clearSoundCache(): void {
  cache.clear();
}

/**
 * Only for scripts: what has already been decoded, by URL.
 */
export const soundCache = (): ReadonlyMap<string, AudioBuffer | null> => cache;
