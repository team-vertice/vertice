// Comandos que os bots de cada canal anunciam: pede ao servidor e guarda na
// store. Fica ao lado de `pessoas.ts` porque o caminho é o mesmo — quem enxerga
// a sala pergunta, e o servidor responde pelo mesmo canal de sinalização.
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
 * Pede os comandos do canal. Diferente da lista de pessoas, esta lista muda
 * quando um bot conecta ou registra um comando novo — por isso o pedido é
 * repetido a cada abertura do autocompletar, e não só na primeira vez.
 */
export function pedirComandos(code: string): void {
  if (!code || !ligacao) return;
  useComandos.getState().carregar(code);
  ligacao.enviar({ type: "sala:comandos", code });
}
