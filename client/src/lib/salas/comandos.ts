// Commands that the bots on each channel announce: ask the server and save in the
// store. It is next to `pessoas.ts` because the path is the same — whoever sees
// the room asks, and the server responds via the same signaling channel.
import { useComandos } from "@/stores/comandos";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDosComandos {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
}

let ligacao: CanalDosComandos | null = null;

export function ligarComandos({ canal }: { canal: CanalDosComandos }): () => void {
  ligacao = canal;
  const comandos = () => useComandos.getState();
  const desligar = canal.aoReceber((mensagem) => {
    switch (mensagem.type) {
      case "sala:comandos":
        comandos().aplicar(mensagem.code, mensagem.bots ?? []);
        return;
      case "sala-apagada":
        comandos().esquecer(mensagem.code);
        return;
    }
  });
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
  if (!code || !ligacao) return;
  useComandos.getState().carregar(code);
  ligacao.enviar({ type: "sala:comandos", code });
}
