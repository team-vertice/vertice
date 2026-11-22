// Audible warnings. Touch the master of the conversation graph: follow the general volume
// and, because they are the sound of the app itself, they do not leak into the transmission (in Linux
// stay out of capture; on Windows the canceller removes them). Go deafened shut up
// the voices, not the master — the runtime decides which warning sounds deafened.
import { AUDIO } from "@/config";
import type { SoundNotice } from "@/types/domain";
import { getContext, getMaster } from "./graph";

// Each event accepts more than one file name: the first one that exists wins.
// This way you can rename "daefen.mp3" to "deafen.mp3" without changing the code.
const ARQUIVOS: Record<SoundNotice, string[]> = {
  entrou: ["connect", "join"],
  moveu: ["move", "move-wav"],
  saiu: ["disconnect", "leave"],
  microfone: ["mute", "unmute"],
  surdez: ["deafen", "daefen", "undeafen"],
  tela: ["share-screen", "screen-share", "share"],
  shake: ["shaking"],
  notificacao: ["notification"],
};

const soundsName: { [key: string]: string } = {
  connect: "connect.wav",
  move: "move.mp3",
  "move-wav": "move.wav",
  daefen: "daefen.mp3",
  disconnect: "disconnect.wav",
  mute: "mute.mp3",
  unmute: "unmute.mp3",
  undaefen: "undaefen.mp3",
  notification: "notification.mp3",
  "share-screen": "share-screen.mp3",
  shaking: "shaking.mp3",
};

const cache = new Map<string, AudioBuffer | null>();
let ganho: GainNode | null = null;

async function carregar(name: string): Promise<AudioBuffer | null> {
  const guardado = cache.get(name);
  if (guardado !== undefined) return guardado;

  // Alternative name without file: skip, instead of asking for "assets/sounds/undefined"
  // (the server returns the page, and the decoder complains to the console).
  const file = soundsName[name];
  if (!file) return null;
  const contexto = getContext();
  if (!contexto) return null;
  try {
    const resposta = await fetch(`assets/sounds/${file}`);
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    const buffer = await contexto.decodeAudioData(await resposta.arrayBuffer());
    cache.set(name, buffer);
    return buffer;
  } catch (failure) {
    console.warn(`Sound notice ${name} unavailable:`, (failure as Error).message);
    cache.set(name, null);
    return null;
  }
}

export async function tocarAviso(
  event: SoundNotice,
  ativo: boolean,
  ligado = false,
): Promise<void> {
  if (!ativo) return;
  const contexto = getContext();
  const master = getMaster();
  if (!contexto || !master) return;

  // Toggle events have one file per direction: turning on (unmute/undeafen) is
  // not the same sound as turning off. Other events keep their single list.
  const names =
    event === "microfone"
      ? ligado
        ? ["unmute", "mute"]
        : ["mute", "unmute"]
      : event === "surdez"
        ? ligado
          ? ["undaefen", "undeafen"]
          : ["daefen", "deafen"]
        : ARQUIVOS[event];

  let buffer: AudioBuffer | null = null;
  for (const name of names) {
    buffer = await carregar(name);
    if (buffer) break;
  }
  if (!buffer) return;

  try {
    ganho ??= contexto.createGain();
    ganho.gain.value = AUDIO.ganhoDosAvisos;
    ganho.connect(master);
    const fonte = contexto.createBufferSource();
    fonte.buffer = buffer;
    fonte.connect(ganho);
    fonte.start();
  } catch (failure) {
    console.warn("Could not play the sound notice:", failure);
  }
}

/**
 * Only for scripts: what has already been decoded, by file name.
 */
export const soundCache = (): ReadonlyMap<string, AudioBuffer | null> => cache;
