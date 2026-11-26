// Client-side effects: keeps list in sync, rings when someone
// press and increase the new ones by HTTP. Like chat, it just depends on the channel
// signaling — not from the runtime.
import { i18n } from "@/i18n";
import { getContext, getMaster } from "@/lib/audio/graph";
import { translateServerMessage } from "@/lib/serverMessages";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useEffects } from "@/stores/effects";
import type { ChatChannel } from "@/lib/chat/client";

interface Connection {
  channel: ChatChannel;
  server: () => string;
}

/**
 * How long the icon stays on the card of the person who touched it.
 */
const ICON_DURATION_MS = 3500;

let connection: Connection | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

function load(id: string): Promise<AudioBuffer | null> {
  let ready = buffers.get(id);
  if (!ready) {
    ready = (async () => {
      const context = getContext();
      if (!context || !connection) return null;
      try {
        const response = await fetch(`${connection.server()}/efeitos/${id}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await context.decodeAudioData(await response.arrayBuffer());
      } catch (failure) {
        console.warn(`Effect ${id} unavailable:`, (failure as Error).message);
        buffers.delete(id); // try again on the next touch
        return null;
      }
    })();
    buffers.set(id, ready);
  }
  return ready;
}

async function playSound(id: string): Promise<void> {
  // The deafened person does not hear anything about the call, nor does the panel; the icon appears the same way.
  if (useAudio.getState().deafened) return;
  const buffer = await load(id);
  const context = getContext();
  const master = getMaster();
  if (!buffer || !context || !master) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  // Volume only of effects, local: applies to mine and others.
  const gain = context.createGain();
  gain.gain.value = useAudio.getState().effectsVolume;
  source.connect(gain);
  gain.connect(master);
  source.start();
}

export function connectEffects(newConnection: Connection): () => void {
  connection = newConnection;
  const requestList = () => newConnection.channel.enviar({ type: "efeito:listar" });
  const disconnect = newConnection.channel.aoReceber((message) => {
    switch (message.type) {
      // Once identified (or after returning from a fall), ask for the list.
      case "authenticated":
      case "retomado":
        requestList();
        return;
      case "efeito:lista":
        useEffects.getState().setList(message.efeitos);
        return;
      case "efeito:novo":
        useEffects.getState().add(message.efeito);
        void load(message.efeito.id); // already leaves it decoded for the first ring
        return;
      case "efeito:removido":
        useEffects.getState().remove(message.id);
        buffers.delete(message.id);
        return;
      case "efeito:tocou": {
        const { show, hide } = useEffects.getState();
        show(message.from, { icon: message.icone, text: message.texto });
        const tap = useEffects.getState().playing[message.from]?.tap;
        if (tap !== undefined)
          window.setTimeout(() => hide(message.from, tap), ICON_DURATION_MS);
        void playSound(message.id);
        return;
      }
    }
  });
  // Already authenticated when the connection is created (e.g. recharging the module): order now.
  if (useCall.getState().authenticated) requestList();
  return () => {
    disconnect();
    if (connection === newConnection) connection = null;
  };
}

export const playEffect = (id: string): void => {
  // Surdo does not use the effects (the server also refuses).
  if (useAudio.getState().deafened) return;
  connection?.channel.enviar({ type: "efeito:tocar", id });
};

export const removeEffect = (id: string): void =>
  connection?.channel.enviar({ type: "efeito:remover", id });

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * A new effect appears. Returns the reason when it fails, or null if it succeeds.
 */
export async function createEffect(
  audio: Blob,
  text: string,
  icon: string,
): Promise<string | null> {
  const current = connection;
  if (!current?.channel.token) return i18n.t("effects.errors.offline");
  try {
    const response = await fetch(`${current.server()}/efeitos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${current.channel.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        texto: text,
        icone: icon,
        // File without declared type: the decoder recognizes it by content.
        mime: audio.type.startsWith("audio/") ? audio.type : "audio/mpeg",
        audio: await toBase64(audio),
      }),
    });
    if (response.ok) return null;
    const serverError = (await response.json().catch(() => ({}))).erro as
      | string
      | undefined;
    if (serverError) return translateServerMessage(serverError);
    // No body: The responder is not a server with the effects panel.
    if (response.status === 404 || response.status === 503)
      return i18n.t("effects.errors.unsupported");
    return i18n.t("effects.errors.createFailed", {
      status: response.status,
    });
  } catch {
    return i18n.t("effects.errors.server");
  }
}
