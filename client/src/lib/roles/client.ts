// The role client: speaks protocol `role:*` through the channel that already exists and
// gather what arrives at the store. It depends only on the channel interface — not the runtime,
// neither WebRTC nor audio.
import { translateServerMessage } from "@/lib/serverMessages";
import { useRoles } from "@/stores/roles";
import type { ClientMessage, ServerMessage } from "@/types/signaling";

export interface RolesChannel {
  onMessage: (listener: (message: ServerMessage) => void) => () => void;
  send: (message: ClientMessage) => void;
}

let connection: RolesChannel | null = null;

export function connectRoles({ channel }: { channel: RolesChannel }): () => void {
  connection = channel;
  const roles = () => useRoles.getState();
  const unsubscribe = channel.onMessage((message) => {
    switch (message.type) {
      case "role:listed":
        roles().applyList(message.roles, message.myMaxRole);
        roles().setError(null);
        return;
      case "role:created":
      case "role:updated":
        // The full list arrives soon after; here we just remove the "saving".
        roles().setSaving(false);
        return;
      case "role:removed":
        roles().setSaving(false);
        return;
      case "member:listed":
        roles().applyMembers(message.members);
        return;
      case "member:updated":
        roles().applyMember(message.member);
        roles().setSaving(false);
        return;
      case "account:error":
        if (
          !message.origin?.startsWith("role:") &&
          !message.origin?.startsWith("member:")
        )
          return;
        roles().setError(translateServerMessage(message.message));
        roles().setSaving(false);
        return;
      case "session-expired":
      case "logged-out":
        roles().clear();
        return;
    }
  });
  return () => {
    unsubscribe();
    if (connection === channel) connection = null;
  };
}

export function listRoles(): void {
  useRoles.getState().setLoading(true);
  connection?.send({ type: "role:list" });
}

export function listMembers(): void {
  connection?.send({ type: "member:list" });
}

export function createRole(name: string, color: string, permissions: string[]): void {
  useRoles.getState().setSaving(true);
  useRoles.getState().setError(null);
  connection?.send({ type: "role:create", name, color, permissions: permissions });
}

export function editRole(
  id: string,
  values: { name?: string; color?: string; permissions?: string[] },
): void {
  useRoles.getState().setSaving(true);
  useRoles.getState().setError(null);
  connection?.send({
    type: "role:edit",
    id,
    name: values.name,
    color: values.color,
    permissions: values.permissions,
  });
}

export function removeRole(id: string): void {
  useRoles.getState().setSaving(true);
  useRoles.getState().setError(null);
  connection?.send({ type: "role:remove", id });
}

export function reorderRoles(ids: string[]): void {
  connection?.send({ type: "role:reorder", ids });
}

export function assignRole(accountId: string, roleId: string): void {
  useRoles.getState().setError(null);
  useRoles.getState().setSaving(true);
  connection?.send({ type: "member:assign", accountId, roleId });
}

export function removeRoleFrom(accountId: string, roleId: string): void {
  useRoles.getState().setError(null);
  useRoles.getState().setSaving(true);
  connection?.send({ type: "member:remove", accountId, roleId });
}
