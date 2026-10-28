// Audible warnings. Touch the master of the conversation graph: follow the general volume
// and, because they are the sound of the app itself, they do not leak into the transmission (in Linux
// stay out of capture; on Windows the canceller removes them). Go deafened shut up
// the voices, not the master — the runtime decides which warning sounds deafened.
import { AUDIO } from "@/config";
import type { AvisoSonoro } from "@/types/domain";
import { obterContexto, obterMaster } from "./grafo";

// Each event accepts more than one file name: the first one that exists wins.
// This way you can rename "daefen.mp3" to "deafen.mp3" without changing the code.
const ARQUIVOS: Record<AvisoSonoro, string[]> = {
  entrou: ["connect", "join"],
  saiu: ["disconnect", "leave"],
  microfone: ["mute", "unmute"],
  surdez: ["deafen", "daefen", "undeafen"],
  tela: ["share-screen", "screen-share", "share"],
  shake: ["shaking"],
  notificacao: ["notification"],
};

const soundsName: { [key: string]: string } = {
  connect: "connect.wav",
  daefen: "daefen.mp3",
  disconnect: "disconnect.wav",
  mute: "mute.mp3",
  notification: "notification.mp3",
  "share-screen": "share-screen.mp3",
  shaking: "shaking.mp3",
};

const cache = new Map<string, AudioBuffer | null>();
let ganho: GainNode | null = null;

async function carregar(nome: string): Promise<AudioBuffer | null> {
  const guardado = cache.get(nome);
  if (guardado !== undefined) return guardado;

  // Alternative name without file: skip, instead of asking for "assets/sounds/undefined"
  // (the server returns the page, and the decoder complains to the console).
  const arquivo = soundsName[nome];
  if (!arquivo) return null;
  const contexto = obterContexto();
  if (!contexto) return null;
  try {
    const resposta = await fetch(`assets/sounds/${arquivo}`);
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    const buffer = await contexto.decodeAudioData(await resposta.arrayBuffer());
    cache.set(nome, buffer);
    return buffer;
  } catch (erro) {
    console.warn(`Aviso sonoro ${nome} indisponível:`, (erro as Error).message);
    cache.set(nome, null);
    return null;
  }
}

export async function tocarAviso(
  evento: AvisoSonoro,
  ativo: boolean,
): Promise<void> {
  if (!ativo) return;
  const contexto = obterContexto();
  const master = obterMaster();
  if (!contexto || !master) return;

  let buffer: AudioBuffer | null = null;
  for (const nome of ARQUIVOS[evento]) {
    buffer = await carregar(nome);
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
  } catch (erro) {
    console.warn("Não toquei o aviso sonoro:", erro);
  }
}

/**
 * Only for scripts: what has already been decoded, by file name.
 */
export const cacheDeSons = (): ReadonlyMap<string, AudioBuffer | null> => cache;
