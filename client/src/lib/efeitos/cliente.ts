// Client-side effects: keeps list in sync, rings when someone
// press and increase the new ones by HTTP. Like chat, it just depends on the channel
// signaling — not from the runtime.
import { i18n } from "@/i18n";
import { obterContexto, obterMaster } from "@/lib/audio/grafo";
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useEfeitos } from "@/stores/efeitos";
import type { CanalDoChat } from "@/lib/chat/cliente";

interface Ligacao {
  canal: CanalDoChat;
  servidor: () => string;
}

/**
 * How long the icon stays on the card of the person who touched it.
 */
const TEMPO_DO_ICONE_MS = 3500;

let ligacao: Ligacao | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

function carregar(id: string): Promise<AudioBuffer | null> {
  let pronto = buffers.get(id);
  if (!pronto) {
    pronto = (async () => {
      const contexto = obterContexto();
      if (!contexto || !ligacao) return null;
      try {
        const resposta = await fetch(`${ligacao.servidor()}/efeitos/${id}`);
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        return await contexto.decodeAudioData(await resposta.arrayBuffer());
      } catch (erro) {
        console.warn(`Efeito ${id} indisponível:`, (erro as Error).message);
        buffers.delete(id); // try again on the next touch
        return null;
      }
    })();
    buffers.set(id, pronto);
  }
  return pronto;
}

async function tocarSom(id: string): Promise<void> {
  // The deafened person does not hear anything about the call, nor does the panel; the icon appears the same way.
  if (useAudio.getState().surdo) return;
  const buffer = await carregar(id);
  const contexto = obterContexto();
  const master = obterMaster();
  if (!buffer || !contexto || !master) return;
  const fonte = contexto.createBufferSource();
  fonte.buffer = buffer;
  // Volume only of effects, local: applies to mine and others.
  const ganho = contexto.createGain();
  ganho.gain.value = useAudio.getState().volumeDosEfeitos;
  fonte.connect(ganho);
  ganho.connect(master);
  fonte.start();
}

export function ligarEfeitos(newItem: Ligacao): () => void {
  ligacao = newItem;
  const pedirLista = () => newItem.canal.enviar({ type: "efeito:listar" });
  const desligar = newItem.canal.aoReceber((message) => {
    switch (message.type) {
      // Once identified (or after returning from a fall), ask for the list.
      case "authenticated":
      case "retomado":
        pedirLista();
        return;
      case "efeito:lista":
        useEfeitos.getState().definirLista(message.efeitos);
        return;
      case "efeito:novo":
        useEfeitos.getState().adicionar(message.efeito);
        void carregar(message.efeito.id); // already leaves it decoded for the first ring
        return;
      case "efeito:removido":
        useEfeitos.getState().remover(message.id);
        buffers.delete(message.id);
        return;
      case "efeito:tocou": {
        const { mostrar, esconder } = useEfeitos.getState();
        mostrar(message.from, { icone: message.icone, texto: message.texto });
        const toque = useEfeitos.getState().tocando[message.from]?.toque;
        if (toque !== undefined)
          window.setTimeout(() => esconder(message.from, toque), TEMPO_DO_ICONE_MS);
        void tocarSom(message.id);
        return;
      }
    }
  });
  // Already authenticated when the connection is created (e.g. recharging the module): order now.
  if (useChamada.getState().autenticado) pedirLista();
  return () => {
    desligar();
    if (ligacao === newItem) ligacao = null;
  };
}

export const tocarEfeito = (id: string): void => {
  // Surdo does not use the effects (the server also refuses).
  if (useAudio.getState().surdo) return;
  ligacao?.canal.enviar({ type: "efeito:tocar", id });
};

export const removerEfeito = (id: string): void =>
  ligacao?.canal.enviar({ type: "efeito:remover", id });

function paraBase64(blob: Blob): Promise<string> {
  return new Promise((ok, failure) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).split(",")[1] ?? "");
    leitor.onerror = () => failure(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

/**
 * A new effect appears. Returns the reason when it fails, or null if it succeeds.
 */
export async function criarEfeito(
  audio: Blob,
  text: string,
  icon: string,
): Promise<string | null> {
  const atual = ligacao;
  if (!atual?.canal.token) return i18n.t("effects.errors.offline");
  try {
    const resposta = await fetch(`${atual.servidor()}/efeitos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${atual.canal.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        texto: text,
        icone: icon,
        // File without declared type: the decoder recognizes it by content.
        mime: audio.type.startsWith("audio/") ? audio.type : "audio/mpeg",
        audio: await paraBase64(audio),
      }),
    });
    if (resposta.ok) return null;
    const error = (await resposta.json().catch(() => ({}))).erro as
      | string
      | undefined;
    if (error) return traduzirMensagemDoServidor(error);
    // No body: The responder is not a server with the effects panel.
    if (resposta.status === 404 || resposta.status === 503)
      return i18n.t("effects.errors.unsupported");
    return i18n.t("effects.errors.createFailed", {
      status: resposta.status,
    });
  } catch {
    return i18n.t("effects.errors.server");
  }
}
