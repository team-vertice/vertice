// Permissões por sala do lado do cliente: fala o protocolo `sala:*` pelo canal
// que já existe e junta o que chega na store. Depende só da interface do canal.
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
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
        permissoes().aplicar({
          alvo: { tipo: "sala", id: mensagem.code },
          permanente: mensagem.permanente,
          herdaGrupo: mensagem.herdaGrupo,
          grupo: mensagem.grupo,
          permissoes: mensagem.permissoes,
          catalogo: mensagem.catalogo,
          cargos: mensagem.cargos,
          membros: mensagem.membros,
        });
        return;
      case "sala:grupo:permissoes":
        permissoes().aplicar({
          alvo: { tipo: "grupo", id: mensagem.grupoId, nome: mensagem.nome },
          permissoes: mensagem.permissoes,
          catalogo: mensagem.catalogo,
          cargos: mensagem.cargos,
          membros: mensagem.membros,
        });
        return;
      case "sala:erro":
        permissoes().definirErro(
          traduzirMensagemDoServidor(mensagem.message),
        );
        return;
      case "sala-apagada": {
        // A sala apagada não tem mais permissões para mostrar.
        const aberto = permissoes().alvo;
        if (aberto?.tipo === "sala" && aberto.id === mensagem.code) permissoes().fechar();
        return;
      }
    }
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/** Abre a tela de uma sala e pede o mapa de exceções ao servidor. */
export function abrirPermissoesDaSala(code: string): void {
  usePermissoesDeSala.getState().abrir({ tipo: "sala", id: code });
  ligacao?.enviar({ type: "sala:permissoes", code });
}

/**
 * Abre a tela das exceções de um grupo — as que as salas dele podem herdar.
 * Só Dono/Administrador chega aqui (o servidor confere de novo).
 */
export function abrirPermissoesDoGrupo(grupoId: string, nome: string): void {
  usePermissoesDeSala.getState().abrir({ tipo: "grupo", id: grupoId, nome });
  ligacao?.enviar({ type: "sala:grupo:permissoes", grupoId });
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

/** Mesma coisa no grupo: vale para todas as salas que herdam dele. */
export function definirPermissaoDoGrupo(
  grupoId: string,
  alvo: string,
  chave: PermissaoDeSala,
  valor: ValorDePermissao | null,
): void {
  const estado = usePermissoesDeSala.getState();
  estado.definirErro(null);
  estado.definirSalvando(true);
  ligacao?.enviar({ type: "sala:grupo:permissao", grupoId, alvo, chave, valor });
}

/**
 * Liga/desliga a herança do grupo nesta sala. É uma opção à parte da sala e
 * pode ser revertida a qualquer momento — desligar volta a valer só o que está
 * na própria sala.
 */
export function definirHerancaDaSala(code: string, herdar: boolean): void {
  const estado = usePermissoesDeSala.getState();
  estado.definirErro(null);
  estado.definirSalvando(true);
  ligacao?.enviar({ type: "sala:herdar", code, herdar });
}

/** Apaga a sala de vez. Quem está dentro recebe `sala-apagada` do servidor. */
export function apagarSala(code: string): void {
  ligacao?.enviar({ type: "sala:apagar", code });
}
