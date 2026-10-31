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
import { enderecoHttpDoServidor } from "@/lib/signaling/client";
import { useIdentity } from "@/stores/identity";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface CanalDeIdentidade {
  aoReceber: (ouvinte: (mensagem: ServerMessage) => void) => () => void;
  enviar: (mensagem: ClientMessage) => void;
  /** Access JWT; authenticates the avatar upload. */
  readonly token: string | null;
}

let ligacao: CanalDeIdentidade | null = null;

export function ligarIdentidade({ canal }: { canal: CanalDeIdentidade }): () => void {
  ligacao = canal;
  const identidade = () => useIdentity.getState();
  const desligar = canal.aoReceber((message) => {
    switch (message.type) {
      // The server resent the profile: it worked, and the form can be returned.
      case "conta:perfil":
        identidade().definirSalvando(false);
        identidade().definirErro(null);
        return;
      case "conta:erro":
        if (!message.origem?.startsWith("conta:")) return;
        identidade().definirSalvando(false);
        identidade().definirErro(
          translateServerMessage(message.message),
        );
        return;
      case "sessao-expirada":
      case "deslogado":
        identidade().limpar();
        return;
    }
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/**
 * Change the name that appears to others. No deadline: the deadline is upon login. O
 * server refuses repeated name (nickname or login) and returns the reason.
 */
export function setDisplayName(exibicao: string): void {
  useIdentity.getState().definirSalvando(true);
  useIdentity.getState().definirErro(null);
  ligacao?.enviar({ type: "conta:exibicao", exibicao });
}

/**
 * Change login. Asks for the current password — the account without a password (Google only) changes without
 * her, and the server knows this.
 */
export function trocarUsuario(user: string, password: string): void {
  useIdentity.getState().definirSalvando(true);
  useIdentity.getState().definirErro(null);
  ligacao?.enviar({ type: "conta:usuario", usuario: user, senha: password });
}

/**
 * Save the preference in the account; the new profile returns to `conta:perfil`.
 */
export function setLanguage(language: Language): void {
  ligacao?.enviar({ type: "conta:idioma", idioma: language });
}

/**
 * Uploads an image or GIF. The server stores it in the avatars bucket section,
 * updates the profile and re-announces it through `conta:perfil`.
 */
export async function uploadAvatar(file: File): Promise<void> {
  const token = ligacao?.token;
  const identity = useIdentity.getState();
  if (!token) {
    identity.definirErro(i18n.t("auth.account.avatarOffline"));
    throw new Error("offline");
  }
  identity.definirSalvando(true);
  identity.definirErro(null);
  try {
    const response = await fetch(`${enderecoHttpDoServidor()}/conta/avatar`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": file.type || "application/octet-stream",
      },
      body: file,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.erro ?? i18n.t("auth.account.avatarError"));
    identity.definirSalvando(false);
  } catch (error) {
    identity.definirSalvando(false);
    identity.definirErro(
      error instanceof Error ? error.message : i18n.t("auth.account.avatarError"),
    );
    throw error;
  }
}
