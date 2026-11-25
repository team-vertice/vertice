// The role client: speaks protocol `cargo:*` through the channel that already exists and
// gather what arrives at the store. It depends only on the channel interface — not the runtime,
// neither WebRTC nor audio.
import { translateServerMessage } from "@/lib/serverMessages";
import { useRoles } from "@/stores/roles";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface RolesChannel {
  aoReceber: (ouvinte: (mensagem: ServerMessage) => void) => () => void;
  enviar: (mensagem: ClientMessage) => void;
}

let ligacao: RolesChannel | null = null;

export function connectRoles({ canal }: { canal: RolesChannel }): () => void {
  ligacao = canal;
  const roles = () => useRoles.getState();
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
        roles().definirErro(translateServerMessage(message.message));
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

export function listRoles(): void {
  useRoles.getState().definirCarregando(true);
  ligacao?.enviar({ type: "cargo:listar" });
}

export function listMembers(): void {
  ligacao?.enviar({ type: "membro:listar" });
}

export function createRole(name: string, color: string, permissions: string[]): void {
  useRoles.getState().definirSalvando(true);
  useRoles.getState().definirErro(null);
  ligacao?.enviar({ type: "cargo:criar", nome: name, cor: color, permissoes: permissions });
}

export function editRole(
  id: string,
  values: { name?: string; color?: string; permissions?: string[] },
): void {
  useRoles.getState().definirSalvando(true);
  useRoles.getState().definirErro(null);
  ligacao?.enviar({
    type: "cargo:editar",
    id,
    nome: values.name,
    cor: values.color,
    permissoes: values.permissions,
  });
}

export function removeRole(id: string): void {
  useRoles.getState().definirSalvando(true);
  useRoles.getState().definirErro(null);
  ligacao?.enviar({ type: "cargo:remover", id });
}

export function reorderRoles(ids: string[]): void {
  ligacao?.enviar({ type: "cargo:reordenar", ids });
}

export function assignRole(contaId: string, cargoId: string): void {
  useRoles.getState().definirErro(null);
  useRoles.getState().definirSalvando(true);
  ligacao?.enviar({ type: "membro:atribuir", contaId, cargoId });
}

export function removeRoleFrom(contaId: string, cargoId: string): void {
  useRoles.getState().definirErro(null);
  useRoles.getState().definirSalvando(true);
  ligacao?.enviar({ type: "membro:retirar", contaId, cargoId });
}
