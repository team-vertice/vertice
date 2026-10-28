// The client's own account identity: nickname and login change. Speak the
// protocol `conta:*` over the channel that already exists. It just depends on the interface
// channel — not from the runtime, not from WebRTC.
//
// The new profile for this account arrives via `conta:perfil` (the same route as a
// change of role) and the call store is the one who stores it. Here are just the
// "recording" and the Account tab error: `conta:erro` is divided with the roles, and
// `origem` says who the message is from.
import type { Idioma } from "@/i18n/idiomas";
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
import { useIdentidade } from "@/stores/identidade";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDeIdentidade {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
}

let ligacao: CanalDeIdentidade | null = null;

export function ligarIdentidade({ canal }: { canal: CanalDeIdentidade }): () => void {
  ligacao = canal;
  const identidade = () => useIdentidade.getState();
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
          traduzirMensagemDoServidor(message.message),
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
export function definirExibicao(exibicao: string): void {
  useIdentidade.getState().definirSalvando(true);
  useIdentidade.getState().definirErro(null);
  ligacao?.enviar({ type: "conta:exibicao", exibicao });
}

/**
 * Change login. Asks for the current password — the account without a password (Google only) changes without
 * her, and the server knows this.
 */
export function trocarUsuario(user: string, password: string): void {
  useIdentidade.getState().definirSalvando(true);
  useIdentidade.getState().definirErro(null);
  ligacao?.enviar({ type: "conta:usuario", usuario: user, senha: password });
}

/**
 * Save the preference in the account; the new profile returns to `conta:perfil`.
 */
export function definirIdioma(language: Idioma): void {
  ligacao?.enviar({ type: "conta:idioma", idioma: language });
}
