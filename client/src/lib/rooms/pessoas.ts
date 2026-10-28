// Who sees each channel: asks the server for the channel that already exists and saves it
// in the store. Stays out of lib/rooms/cliente.ts (permissions) on purpose — a
// The list is public to anyone who sees the room and is not managed.
import { usePessoas } from "@/stores/pessoas";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDasPessoas {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
}

let ligacao: CanalDasPessoas | null = null;

export function ligarPessoas({ canal }: { canal: CanalDasPessoas }): () => void {
  ligacao = canal;
  const people = () => usePessoas.getState();
  const desligar = canal.aoReceber((message) => {
    switch (message.type) {
      case "sala:pessoas":
        people().aplicar(message.code, message.pessoas ?? [], message.erro ?? null);
        return;
      case "sala-apagada":
        people().esquecer(message.code);
        return;
    }
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/**
 * Ask for the room list. The server responds and starts notifying you of changes
 * (entered, left, went offline) for the same `sala:pessoas`, so a list already
 * received does not need to be requested again — only when the previous request failed.
 */
export function pedirPessoas(code: string): void {
  if (!code || !ligacao) return;
  const state = usePessoas.getState();
  if (state.listas[code] && !state.erro[code]) return;
  state.carregar(code);
  ligacao.enviar({ type: "sala:pessoas", code });
}
