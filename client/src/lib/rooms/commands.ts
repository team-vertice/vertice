// Commands that the bots on each channel announce: ask the server and save in the
// store. It is next to `people.ts` because the path is the same — whoever sees
// the room asks, and the server responds via the same signaling channel.
import { useCommands } from "@/stores/commands";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface CanalDosComandos {
  aoReceber: (ouvinte: (mensagem: ServerMessage) => void) => () => void;
  enviar: (mensagem: ClientMessage) => void;
}

let ligacao: CanalDosComandos | null = null;
/** Room asked before the signaling channel existed (the composer can mount first). */
let pendente: string | null = null;

export function ligarComandos({ canal }: { canal: CanalDosComandos }): () => void {
  ligacao = canal;
  const comandos = () => useCommands.getState();
  const desligar = canal.aoReceber((message) => {
    switch (message.type) {
      case "sala:comandos":
        comandos().aplicar(message.code, message.bots ?? []);
        return;
      case "sala-apagada":
        comandos().esquecer(message.code);
        return;
    }
  });
  // The composer asks when the room opens; if that happened before the socket
  // was registered, the request was queued instead of lost.
  if (pendente) {
    const code = pendente;
    pendente = null;
    pedirComandos(code);
  }
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/**
 * Asks for channel commands. Unlike the list of people, this list changes
 * when a bot connects or registers a new command — that's why the request is
 * repeated each time autocomplete is opened, and not just the first time.
 */
export function pedirComandos(code: string): void {
  if (!code) return;
  useCommands.getState().carregar(code);
  if (!ligacao) {
    pendente = code;
    return;
  }
  ligacao.enviar({ type: "sala:comandos", code });
}
