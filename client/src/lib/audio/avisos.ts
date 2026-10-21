// Avisos sonoros. Tocam no master do grafo da conversa: seguem o volume geral
// e, por serem som do próprio app, não vazam para a transmissão (no Linux
// ficam fora da captura; no Windows o cancelador os remove). Ficar surdo cala
// as vozes, não o master — quem decide que aviso toca surdo é o runtime.
import { AUDIO } from "@/config";
import type { AvisoSonoro } from "@/types/domain";
import { obterContexto, obterMaster } from "./grafo";

// Cada evento aceita mais de um nome de arquivo: o primeiro que existir vence.
// Assim dá para renomear "daefen.mp3" para "deafen.mp3" sem mexer no código.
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

  // Nome alternativo sem arquivo: pular, em vez de pedir "assets/sounds/undefined"
  // (o servidor devolve a página, e o decodificador reclama no console).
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

/** Só para os roteiros: o que já foi decodificado, por nome de arquivo. */
export const cacheDeSons = (): ReadonlyMap<string, AudioBuffer | null> => cache;
