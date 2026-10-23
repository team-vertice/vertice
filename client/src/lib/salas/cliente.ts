// Permissões por sala do lado do cliente: fala o protocolo `sala:*` pelo canal
// que já existe e junta o que chega na store. Depende só da interface do canal.
import { usePermissoesDeSala } from "@/stores/permissoesDeSala";
import type { PermissaoDeSala, ValorDePermissao } from "@/types/cargos";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDasSalas {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
}

let ligacao: CanalDasSalas | null = null;

export function ligarPermissoesDeSala({ canal }: { canal: CanalDasSalas }): () => void {
  ligacao = canal;
  const permissoes = () => usePermissoesDeSala.getState();
  const desligar = canal.aoReceber((mensagem) => {
    switch (mensagem.type) {
      case "sala:permissoes":
        permissoes().aplicar(mensagem);
        return;
      case "sala:erro":
        permissoes().definirErro(mensagem.message);
        return;
      case "sala-apagada":
        // A sala apagada não tem mais permissões para mostrar.
        if (permissoes().code === mensagem.code) permissoes().fechar();
        return;
    }
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/** Abre a tela de uma sala e pede o mapa de exceções ao servidor. */
export function abrirPermissoesDaSala(code: string): void {
  usePermissoesDeSala.getState().abrir(code);
  ligacao?.enviar({ type: "sala:permissoes", code });
}

export function fecharPermissoesDaSala(): void {
  usePermissoesDeSala.getState().fechar();
}

/** `valor: null` volta a herdar. O servidor responde com o mapa já atualizado. */
export function definirPermissaoDaSala(
  code: string,
  alvo: string,
  chave: PermissaoDeSala,
  valor: ValorDePermissao | null,
): void {
  const estado = usePermissoesDeSala.getState();
  estado.definirErro(null);
  estado.definirSalvando(true);
  ligacao?.enviar({ type: "sala:permissao", code, alvo, chave, valor });
}

/** Apaga a sala de vez. Quem está dentro recebe `sala-apagada` do servidor. */
export function apagarSala(code: string): void {
  ligacao?.enviar({ type: "sala:apagar", code });
}
