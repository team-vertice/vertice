// The role client: speaks protocol `cargo:*` through the channel that already exists and
// gather what arrives at the store. It depends only on the channel interface — not the runtime,
// neither WebRTC nor audio.
import { translateServerMessage } from "@/lib/serverMessages";
import { useRoles } from "@/stores/roles";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface RolesChannel {
  onMessage: (ouvinte: (mensagem: ServerMessage) => void) => () => void;
  send: (mensagem: ClientMessage) => void;
}

let ligacao: RolesChannel | null = null;

export function connectRoles({ canal }: { canal: RolesChannel }): () => void {
  ligacao = canal;
  const roles = () => useRoles.getState();
  const desligar = canal.onMessage((message) => {
    switch (message.type) {
      case "cargo:lista":
        roles().applyList(message.cargos, message.meuCargoMaximo);
        roles().setError(null);
        return;
      case "cargo:criado":
      case "cargo:atualizado":
        // The full list arrives soon after; here we just remove the "saving".
        roles().setSaving(false);
        return;
      case "cargo:removido":
        roles().setSaving(false);
        return;
      case "membro:lista":
        roles().applyMembers(message.membros);
        return;
      case "membro:atualizado":
        roles().applyMember(message.membro);
        roles().setSaving(false);
        return;
      case "conta:erro":
        roles().setError(translateServerMessage(message.message));
        roles().setSaving(false);
        return;
      case "sessao-expirada":
      case "deslogado":
        roles().clear();
        return;
    }
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

export function listRoles(): void {
  useRoles.getState().setLoading(true);
  ligacao?.send({ type: "cargo:listar" });
}

export function listMembers(): void {
  ligacao?.send({ type: "membro:listar" });
}

export function createRole(name: string, color: string, permissions: string[]): void {
  useRoles.getState().setSaving(true);
  useRoles.getState().setError(null);
  ligacao?.send({ type: "cargo:criar", nome: name, cor: color, permissoes: permissions });
}

export function editRole(
  id: string,
  values: { name?: string; color?: string; permissions?: string[] },
): void {
  useRoles.getState().setSaving(true);
  useRoles.getState().setError(null);
  ligacao?.send({
    type: "cargo:editar",
    id,
    nome: values.name,
    cor: values.color,
    permissoes: values.permissions,
  });
}

export function removeRole(id: string): void {
  useRoles.getState().setSaving(true);
  useRoles.getState().setError(null);
  ligacao?.send({ type: "cargo:remover", id });
}

export function reorderRoles(ids: string[]): void {
  ligacao?.send({ type: "cargo:reordenar", ids });
}

export function assignRole(contaId: string, cargoId: string): void {
  useRoles.getState().setError(null);
  useRoles.getState().setSaving(true);
  ligacao?.send({ type: "membro:atribuir", contaId, cargoId });
}

export function removeRoleFrom(contaId: string, cargoId: string): void {
  useRoles.getState().setError(null);
  useRoles.getState().setSaving(true);
  ligacao?.send({ type: "membro:retirar", contaId, cargoId });
}
