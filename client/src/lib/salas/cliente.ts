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
  const permissions = () => usePermissoesDeSala.getState();
  const desligar = canal.aoReceber((message) => {
    switch (message.type) {
      case "sala:permissoes":
        permissions().aplicar({
          alvo: { tipo: "sala", id: message.code },
          permanente: message.permanente,
          herdaGrupo: message.herdaGrupo,
          grupo: message.grupo,
          permissoes: message.permissoes,
          catalogo: message.catalogo,
          cargos: message.cargos,
          membros: message.membros,
        });
        return;
      case "sala:grupo:permissoes":
        permissions().aplicar({
          alvo: { tipo: "grupo", id: message.grupoId, nome: message.nome },
          permissoes: message.permissoes,
          catalogo: message.catalogo,
          cargos: message.cargos,
          membros: message.membros,
        });
        return;
      case "sala:erro":
        permissions().definirErro(
          traduzirMensagemDoServidor(message.message),
        );
        return;
      case "sala-apagada": {
        // The deleted room no longer has permissions to show.
        const aberto = permissions().alvo;
        if (aberto?.tipo === "sala" && aberto.id === message.code) permissions().fechar();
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
export function abrirPermissoesDoGrupo(grupoId: string, name: string): void {
  usePermissoesDeSala.getState().abrir({ tipo: "grupo", id: grupoId, nome: name });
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
  key: PermissaoDeSala,
  value: ValorDePermissao | null,
): void {
  const state = usePermissoesDeSala.getState();
  state.definirErro(null);
  state.definirSalvando(true);
  ligacao?.enviar({ type: "sala:permissao", code, alvo, chave: key, valor: value });
}

/**
 * Same thing in the group: it applies to all rooms that inherit from it.
 */
export function definirPermissaoDoGrupo(
  grupoId: string,
  alvo: string,
  key: PermissaoDeSala,
  value: ValorDePermissao | null,
): void {
  const state = usePermissoesDeSala.getState();
  state.definirErro(null);
  state.definirSalvando(true);
  ligacao?.enviar({ type: "sala:grupo:permissao", grupoId, alvo, chave: key, valor: value });
}

/**
 * Turns group inheritance on/off in this room. It is an option separate from the room and
 * can be reversed at any time — turning off only the value that is
 * in the room itself.
 */
export function definirHerancaDaSala(code: string, herdar: boolean): void {
  const state = usePermissoesDeSala.getState();
  state.definirErro(null);
  state.definirSalvando(true);
  ligacao?.enviar({ type: "sala:herdar", code, herdar });
}

/**
 * Erase the room once and for all. Whoever is inside receives `sala-apagada` from the server.
 */
export function apagarSala(code: string): void {
  ligacao?.enviar({ type: "sala:apagar", code });
}
