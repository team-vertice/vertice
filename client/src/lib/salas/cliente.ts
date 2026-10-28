// Permissions per room on the client side: protocol `sala:*` speaks over the channel
// that already exists and combines what arrives at the store. It just depends on the channel interface.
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
        // The deleted room no longer has permissions to show.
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

/**
 * Open a room screen and ask the server for the exception map.
 */
export function abrirPermissoesDaSala(code: string): void {
  usePermissoesDeSala.getState().abrir({ tipo: "sala", id: code });
  ligacao?.enviar({ type: "sala:permissoes", code });
}

/**
 * Opens a group's exceptions screen — those that its rooms can inherit.
 * Only Owner/Administrator gets here (the server checks again).
 */
export function abrirPermissoesDoGrupo(grupoId: string, nome: string): void {
  usePermissoesDeSala.getState().abrir({ tipo: "grupo", id: grupoId, nome });
  ligacao?.enviar({ type: "sala:grupo:permissoes", grupoId });
}

export function fecharPermissoesDaSala(): void {
  usePermissoesDeSala.getState().fechar();
}

/**
 * `valor: null` inherits again. The server responds with the map already updated.
 */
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

/**
 * Same thing in the group: it applies to all rooms that inherit from it.
 */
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
 * Turns group inheritance on/off in this room. It is an option separate from the room and
 * can be reversed at any time — turning off only the value that is
 * in the room itself.
 */
export function definirHerancaDaSala(code: string, herdar: boolean): void {
  const estado = usePermissoesDeSala.getState();
  estado.definirErro(null);
  estado.definirSalvando(true);
  ligacao?.enviar({ type: "sala:herdar", code, herdar });
}

/**
 * Erase the room once and for all. Whoever is inside receives `sala-apagada` from the server.
 */
export function apagarSala(code: string): void {
  ligacao?.enviar({ type: "sala:apagar", code });
}
