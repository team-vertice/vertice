// O chat do lado do cliente: fala o protocolo `chat:*` pelo canal de
// sinalização que já existe e sobe arquivos por HTTP. Depende só da interface
// do canal — não do runtime, nem do WebRTC, nem do áudio.
import { avisarSeNecessario } from "@/lib/notificacoes/avisar";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import type { TipoDoItem } from "@/types/chat";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDoChat {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
  /** Token da sessão atual; autentica o upload. */
  readonly token: string | null;
}

interface Ligacao {
  canal: CanalDoChat;
  meuNome: () => string;
  /** Endereço HTTP do servidor, sem barra no fim. */
  servidor: () => string;
}

let ligacao: Ligacao | null = null;

const novoIdLocal = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

/**
 * Liga o chat ao canal. Entrar numa sala (ou voltar a ela depois de uma queda)
 * recarrega o histórico; o resto são as mensagens `chat:*`.
 */
export function ligarChat(nova: Ligacao): () => void {
  ligacao = nova;
  const chat = () => useChat.getState();
  const desligar = nova.canal.aoReceber((mensagem) => {
    switch (mensagem.type) {
      case "room-joined":
        chat().entrarNaSala(mensagem.room.code);
        pedirHistorico();
        return;
      case "retomado":
        // Durante a queda podem ter chegado mensagens: pede tudo de novo. Quem
        // só lia de fora precisa pedir para espiar de novo — a conexão é outra.
        if (chat().deFora && chat().sala) {
          ligacao?.canal.enviar({ type: "chat:espiar", sala: chat().sala! });
          chat().definirCarregando(true);
        } else pedirHistorico();
        return;
      case "rooms":
        // A sala que eu só lia sumiu da lista: não há mais o que ler.
        if (chat().deFora && !mensagem.rooms.some((r) => r.code === chat().sala)) deixarDeEspiar();
        return;
      case "chat:historico":
        chat().aplicarHistorico(mensagem);
        return;
      case "chat:mensagem":
        chat().receber(mensagem.mensagem, {
          idLocal: mensagem.idLocal,
          deOutraPessoa: mensagem.mensagem.autor !== nova.meuNome(),
        });
        avisarSeNecessario(mensagem.mensagem);
        return;
      case "chat:fixacao":
        chat().aplicarFixacao(mensagem.mensagem);
        return;
      case "chat:excluida":
        chat().aplicarExclusao(mensagem.mensagem);
        return;
      case "chat:previa":
        chat().aplicarPrevia(mensagem.id, mensagem.previa);
        return;
      case "chat:removidas":
        chat().remover(mensagem.ids);
        return;
      case "chat:erro":
        chat().definirAviso(mensagem.message);
        return;
    }
  });
  return () => {
    desligar();
    if (ligacao === nova) ligacao = null;
  };
}

/** Saiu da sala: o chat dela some da tela. */
export function sairDoChat(): void {
  if (useChat.getState().deFora) ligacao?.canal.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().entrarNaSala(null);
  useChat.getState().fechar();
}

/**
 * Abre o chat de uma sala sem entrar na chamada: lê e escreve, só onde o servidor
 * deixa (salas sem senha). A sala em que a pessoa já está abre o chat normal.
 */
export function espiarChat(codigo: string): void {
  const estou = useChamada.getState().sala?.code;
  if (estou === codigo) {
    // Se uma outra sala estava sendo lida, volta a ser a minha.
    if (useChat.getState().deFora) deixarDeEspiar();
    useChat.getState().abrir();
    return;
  }
  useChat.getState().espiarSala(codigo);
  ligacao?.canal.enviar({ type: "chat:espiar", sala: codigo });
}

/**
 * Termina a leitura de fora: volta ao chat da sala em que a pessoa está, ou,
 * se não está em nenhuma, fecha a gaveta.
 */
export function deixarDeEspiar(): void {
  ligacao?.canal.enviar({ type: "chat:parar-de-espiar" });
  const minha = useChamada.getState().sala?.code ?? null;
  useChat.getState().entrarNaSala(minha);
  if (minha) pedirHistorico();
  else useChat.getState().fechar();
}

/** Fechar a gaveta: quem estava só lendo de fora também deixa de ler. */
export function fecharChat(): void {
  if (useChat.getState().deFora) deixarDeEspiar();
  useChat.getState().fechar();
}

export function pedirHistorico(antesDe?: number): void {
  const { deFora, sala } = useChat.getState();
  if (antesDe) useChat.getState().definirCarregando(true);
  const lendo = deFora && sala ? { sala } : {};
  ligacao?.canal.enviar(antesDe ? { type: "chat:historico", antesDe, ...lendo } : { type: "chat:historico", ...lendo });
}

export function carregarMaisAntigas(): void {
  const primeira = useChat.getState().mensagens[0];
  if (primeira) pedirHistorico(primeira.criadaEm);
}

export function enviarTexto(texto: string): void {
  const limpo = texto.trim();
  if (!limpo) return;
  ligacao?.canal.enviar({ type: "chat:enviar", texto: limpo, idLocal: novoIdLocal() });
}

export function fixar(id: string, fixar: boolean): void {
  ligacao?.canal.enviar({ type: "chat:fixar", id, fixar });
}

/** Só quem enviou pode pedir a exclusão; o servidor confirma a permissão. */
export function apagar(id: string): void {
  ligacao?.canal.enviar({ type: "chat:apagar", id });
}

/** A URL que vem do servidor é relativa a ele, não à página. */
export function urlDoArquivo(relativa: string): string {
  return `${ligacao?.servidor() ?? ""}${relativa}`;
}

/**
 * Sobe um arquivo (ou uma gravação de voz) para a sala. O progresso aparece na
 * gaveta como item "enviando"; quando o servidor anuncia a mensagem, ela
 * substitui o pendente pelo id local.
 */
export function enviarArquivo(
  arquivo: Blob,
  nome: string,
  tipo: Exclude<TipoDoItem, "texto"> = "arquivo",
): Promise<void> {
  const chat = useChat.getState();
  const idLocal = novoIdLocal();
  chat.adicionarPendente(idLocal, nome);
  const atual = ligacao;
  if (!atual?.canal.token) {
    chat.falhar(idLocal, "Sem conexão com o servidor.");
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const pedido = new XMLHttpRequest();
    pedido.open("POST", `${atual.servidor()}/chat/arquivos`);
    pedido.setRequestHeader("Authorization", `Bearer ${atual.canal.token}`);
    pedido.setRequestHeader("Content-Type", arquivo.type || "application/octet-stream");
    pedido.setRequestHeader("X-Vertice-Nome", encodeURIComponent(nome));
    pedido.setRequestHeader("X-Vertice-Tipo", tipo);
    pedido.setRequestHeader("X-Vertice-Id-Local", idLocal);
    pedido.upload.onprogress = (evento) => {
      if (evento.lengthComputable)
        useChat.getState().progredir(idLocal, evento.loaded / evento.total);
    };
    pedido.onload = () => {
      if (pedido.status !== 201) {
        let motivo = "Não consegui enviar o arquivo.";
        try {
          motivo = JSON.parse(pedido.responseText).erro ?? motivo;
        } catch {
          /* resposta sem corpo */
        }
        useChat.getState().falhar(idLocal, motivo);
      }
      // No sucesso, quem tira o pendente é o anúncio da mensagem na sala.
      resolve();
    };
    pedido.onerror = () => {
      useChat.getState().falhar(idLocal, "A conexão caiu durante o envio.");
      resolve();
    };
    pedido.send(arquivo);
  });
}
