// The role client: speaks protocol `cargo:*` through the channel that already exists and
// gather what arrives at the store. It depends only on the channel interface — not the runtime,
// neither WebRTC nor audio.
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
import { useCargos } from "@/stores/cargos";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDeCargos {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
}

let ligacao: CanalDeCargos | null = null;

export function ligarCargos({ canal }: { canal: CanalDeCargos }): () => void {
  ligacao = canal;
  const roles = () => useCargos.getState();
  const desligar = canal.aoReceber((message) => {
    switch (message.type) {
      case "cargo:lista":
        roles().aplicarLista(message.cargos, message.meuCargoMaximo);
        roles().definirErro(null);
        return;
      case "cargo:criado":
      case "cargo:atualizado":
        // The full list arrives soon after; here we just remove the "saving".
        roles().definirSalvando(false);
        return;
      case "cargo:removido":
        roles().definirSalvando(false);
        return;
      case "membro:lista":
        roles().aplicarMembros(message.membros);
        return;
      case "membro:atualizado":
        roles().aplicarMembro(message.membro);
        roles().definirSalvando(false);
        return;
      case "conta:erro":
        roles().definirErro(traduzirMensagemDoServidor(message.message));
        roles().definirSalvando(false);
        return;
      case "sessao-expirada":
      case "deslogado":
        roles().limpar();
        return;
    }
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

export function listarCargos(): void {
  useCargos.getState().definirCarregando(true);
  ligacao?.enviar({ type: "cargo:listar" });
}

export function listarMembros(): void {
  ligacao?.enviar({ type: "membro:listar" });
}

export function criarCargo(name: string, color: string, permissions: string[]): void {
  useCargos.getState().definirSalvando(true);
  useCargos.getState().definirErro(null);
  ligacao?.enviar({ type: "cargo:criar", nome: name, cor: color, permissoes: permissions });
}

export function editarCargo(
  id: string,
  values: { nome?: string; cor?: string; permissoes?: string[] },
): void {
  useCargos.getState().definirSalvando(true);
  useCargos.getState().definirErro(null);
  ligacao?.enviar({ type: "cargo:editar", id, ...values });
}

export function removerCargo(id: string): void {
  useCargos.getState().definirSalvando(true);
  useCargos.getState().definirErro(null);
  ligacao?.enviar({ type: "cargo:remover", id });
}

export function reordenarCargos(ids: string[]): void {
  ligacao?.enviar({ type: "cargo:reordenar", ids });
}

export function atribuirCargo(contaId: string, cargoId: string): void {
  useCargos.getState().definirErro(null);
  useCargos.getState().definirSalvando(true);
  ligacao?.enviar({ type: "membro:atribuir", contaId, cargoId });
}

export function retirarCargo(contaId: string, cargoId: string): void {
  useCargos.getState().definirErro(null);
  useCargos.getState().definirSalvando(true);
  ligacao?.enviar({ type: "membro:retirar", contaId, cargoId });
}
