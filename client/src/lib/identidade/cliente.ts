// O cliente da identidade da própria conta: nick e troca de login. Fala o
// protocolo `conta:*` pelo canal que já existe. Depende só da interface do
// canal — não do runtime, nem do WebRTC.
//
// O perfil novo desta conta chega por `conta:perfil` (o mesmo caminho de uma
// mudança de cargo) e o store da chamada é quem o guarda. Aqui ficam só o
// "gravando" e o erro da aba Conta: `conta:erro` é dividido com os cargos, e
// `origem` diz de quem é o recado.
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
  const desligar = canal.aoReceber((mensagem) => {
    switch (mensagem.type) {
      // O servidor reenviou o perfil: deu certo, e o formulário pode voltar.
      case "conta:perfil":
        identidade().definirSalvando(false);
        identidade().definirErro(null);
        return;
      case "conta:erro":
        if (!mensagem.origem?.startsWith("conta:")) return;
        identidade().definirSalvando(false);
        identidade().definirErro(
          traduzirMensagemDoServidor(mensagem.message),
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
 * Muda o nome que aparece para os outros. Sem prazo: o prazo é do login. O
 * servidor recusa nome repetido (de nick ou de login) e devolve o motivo.
 */
export function definirExibicao(exibicao: string): void {
  useIdentidade.getState().definirSalvando(true);
  useIdentidade.getState().definirErro(null);
  ligacao?.enviar({ type: "conta:exibicao", exibicao });
}

/**
 * Troca o login. Pede a senha atual — a conta sem senha (só Google) troca sem
 * ela, e o servidor sabe disso.
 */
export function trocarUsuario(usuario: string, senha: string): void {
  useIdentidade.getState().definirSalvando(true);
  useIdentidade.getState().definirErro(null);
  ligacao?.enviar({ type: "conta:usuario", usuario, senha });
}

/** Grava a preferência na conta; o perfil novo volta por `conta:perfil`. */
export function definirIdioma(idioma: Idioma): void {
  ligacao?.enviar({ type: "conta:idioma", idioma });
}
