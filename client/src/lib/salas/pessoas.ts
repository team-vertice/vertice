// Quem enxerga cada canal: pede ao servidor pelo canal que já existe e guarda
// na store. Fica fora de lib/salas/cliente.ts (permissões) de propósito — a
// lista é pública para quem vê a sala e não passa por gerenciamento.
import { usePessoas } from "@/stores/pessoas";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDasPessoas {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
}

let ligacao: CanalDasPessoas | null = null;

export function ligarPessoas({ canal }: { canal: CanalDasPessoas }): () => void {
  ligacao = canal;
  const pessoas = () => usePessoas.getState();
  const desligar = canal.aoReceber((mensagem) => {
    switch (mensagem.type) {
      case "sala:pessoas":
        pessoas().aplicar(mensagem.code, mensagem.pessoas ?? [], mensagem.erro ?? null);
        return;
      case "sala-apagada":
        pessoas().esquecer(mensagem.code);
        return;
    }
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/**
 * Pede a lista da sala. O servidor responde e passa a avisar das mudanças
 * (entrou, saiu, ficou offline) pelo mesmo `sala:pessoas`, então uma lista já
 * recebida não precisa ser pedida de novo — só quando o pedido anterior falhou.
 */
export function pedirPessoas(code: string): void {
  if (!code || !ligacao) return;
  const estado = usePessoas.getState();
  if (estado.listas[code] && !estado.erro[code]) return;
  estado.carregar(code);
  ligacao.enviar({ type: "sala:pessoas", code });
}
