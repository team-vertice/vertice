// The client's own account identity: nickname and login change. Speak the
// protocol `conta:*` over the channel that already exists. It just depends on the interface
// channel — not from the runtime, not from WebRTC.
//
// The new profile for this account arrives via `conta:perfil` (the same route as a
// change of role) and the call store is the one who stores it. Here are just the
// "recording" and the Account tab error: `conta:erro` is divided with the roles, and
// `origem` says who the message is from.
import { i18n } from "@/i18n";
import type { Language } from "@/i18n/languages";
import { translateServerMessage } from "@/lib/serverMessages";
import { serverHttpAddress } from "@/lib/signaling/client";
import { useIdentity } from "@/stores/identity";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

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
      case "conta:perfil":
        identity().setSaving(false);
        identity().setError(null);
        return;
      case "conta:erro":
        if (!message.origem?.startsWith("conta:")) return;
        identity().setSaving(false);
        identity().setError(
          translateServerMessage(message.message),
        );
        return;
      case "session-expired":
      case "deslogado":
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
  connection?.send({ type: "conta:exibicao", exibicao: displayName });
}

/**
 * Change login. Asks for the current password — the account without a password (Google only) changes without
 * her, and the server knows this.
 */
export function changeUsername(user: string, password: string): void {
  useIdentity.getState().setSaving(true);
  useIdentity.getState().setError(null);
  connection?.send({ type: "conta:usuario", usuario: user, senha: password });
}

/**
 * Save the preference in the account; the new profile returns to `conta:perfil`.
 */
export function setLanguage(language: Language): void {
  connection?.send({ type: "conta:idioma", idioma: language });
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
