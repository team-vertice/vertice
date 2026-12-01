// The client's own account identity: nickname and login change. Speaks the
// `account:*` protocol over the channel that already exists. It depends only on the
// channel interface — not on the runtime, not on WebRTC.
//
// The new profile arrives via `account:profile` (the same route as a role change)
// and the call store keeps it. Here we only track the "saving" state and the
// Account tab error: `account:error` is shared with roles, and `origin` says who
// the message belongs to.
import { i18n } from "@/i18n";
import type { Language } from "@/i18n/languages";
import { translateServerMessage } from "@/lib/serverMessages";
import { serverHttpAddress } from "@/lib/signaling/client";
import { useIdentity } from "@/stores/identity";
import type { ClientMessage, ServerMessage } from "@/types/signaling";

export interface IdentityChannel {
  onMessage: (listener: (message: ServerMessage) => void) => () => void;
  send: (message: ClientMessage) => void;
  /** Access JWT; authenticates the avatar upload. */
  readonly token: string | null;
}

let connection: IdentityChannel | null = null;

export function connectIdentity({ channel }: { channel: IdentityChannel }): () => void {
  connection = channel;
  const identity = () => useIdentity.getState();
  const unsubscribe = channel.onMessage((message) => {
    switch (message.type) {
      // The server resent the profile: it worked, and the form can be returned.
      case "account:profile":
        identity().setSaving(false);
        identity().setError(null);
        return;
      case "account:error":
        if (!message.origin?.startsWith("account:")) return;
        identity().setSaving(false);
        identity().setError(
          translateServerMessage(message.message),
        );
        return;
      case "session-expired":
      case "logged-out":
        identity().clear();
        return;
    }
  });
  return () => {
    unsubscribe();
    if (connection === channel) connection = null;
  };
}

/**
 * Change the name that appears to others. No deadline: the deadline is upon login. O
 * server refuses repeated name (nickname or login) and returns the reason.
 */
export function setDisplayName(displayName: string): void {
  useIdentity.getState().setSaving(true);
  useIdentity.getState().setError(null);
  connection?.send({ type: "account:display", displayName });
}

/**
 * Change login. Asks for the current password — the account without a password (Google only) changes without
 * her, and the server knows this.
 */
export function changeUsername(user: string, password: string): void {
  useIdentity.getState().setSaving(true);
  useIdentity.getState().setError(null);
  connection?.send({ type: "account:username", username: user, password });
}

/**
 * Save the preference in the account; the new profile returns to `conta:perfil`.
 */
export function setLanguage(language: Language): void {
  connection?.send({ type: "account:language", language });
}

/**
 * Uploads an image or GIF. The server stores it in the avatars bucket section,
 * updates the profile and re-announces it through `conta:perfil`.
 */
export async function uploadAvatar(file: File): Promise<void> {
  const token = connection?.token;
  const identity = useIdentity.getState();
  if (!token) {
    identity.setError(i18n.t("auth.account.avatarOffline"));
    throw new Error("offline");
  }
  identity.setSaving(true);
  identity.setError(null);
  try {
    const response = await fetch(`${serverHttpAddress()}/conta/avatar`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": file.type || "application/octet-stream",
      },
      body: file,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.erro ?? i18n.t("auth.account.avatarError"));
    identity.setSaving(false);
  } catch (error) {
    identity.setSaving(false);
    identity.setError(
      error instanceof Error ? error.message : i18n.t("auth.account.avatarError"),
    );
    throw error;
  }
}
