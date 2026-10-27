// Efeitos do lado do cliente: mantém a lista em sincronia, toca quando alguém
// aperta e sobe os novos por HTTP. Como o chat, depende só do canal de
// sinalização — não do runtime.
import { i18n } from "@/i18n";
import { obterContexto, obterMaster } from "@/lib/audio/grafo";
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useEfeitos } from "@/stores/efeitos";
import type { CanalDoChat } from "@/lib/chat/cliente";

interface Ligacao {
  canal: CanalDoChat;
  servidor: () => string;
}

/** Quanto tempo o ícone fica no card de quem tocou. */
const TEMPO_DO_ICONE_MS = 3500;

let ligacao: Ligacao | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

function carregar(id: string): Promise<AudioBuffer | null> {
  let pronto = buffers.get(id);
  if (!pronto) {
    pronto = (async () => {
      const contexto = obterContexto();
      if (!contexto || !ligacao) return null;
      try {
        const resposta = await fetch(`${ligacao.servidor()}/efeitos/${id}`);
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        return await contexto.decodeAudioData(await resposta.arrayBuffer());
      } catch (erro) {
        console.warn(`Efeito ${id} indisponível:`, (erro as Error).message);
        buffers.delete(id); // tenta de novo no próximo toque
        return null;
      }
    })();
    buffers.set(id, pronto);
  }
  return pronto;
}

async function tocarSom(id: string): Promise<void> {
  // Surdo não ouve nada da chamada, nem o painel; o ícone aparece do mesmo jeito.
  if (useAudio.getState().surdo) return;
  const buffer = await carregar(id);
  const contexto = obterContexto();
  const master = obterMaster();
  if (!buffer || !contexto || !master) return;
  const fonte = contexto.createBufferSource();
  fonte.buffer = buffer;
  // Volume só dos efeitos, local: vale para os meus e para os dos outros.
  const ganho = contexto.createGain();
  ganho.gain.value = useAudio.getState().volumeDosEfeitos;
  fonte.connect(ganho);
  ganho.connect(master);
  fonte.start();
}

export function ligarEfeitos(nova: Ligacao): () => void {
  ligacao = nova;
  const pedirLista = () => nova.canal.enviar({ type: "efeito:listar" });
  const desligar = nova.canal.aoReceber((mensagem) => {
    switch (mensagem.type) {
      // Depois de identificado (ou de voltar de uma queda) pede a lista.
      case "authenticated":
      case "retomado":
        pedirLista();
        return;
      case "efeito:lista":
        useEfeitos.getState().definirLista(mensagem.efeitos);
        return;
      case "efeito:novo":
        useEfeitos.getState().adicionar(mensagem.efeito);
        void carregar(mensagem.efeito.id); // já deixa decodificado para o primeiro toque
        return;
      case "efeito:removido":
        useEfeitos.getState().remover(mensagem.id);
        buffers.delete(mensagem.id);
        return;
      case "efeito:tocou": {
        const { mostrar, esconder } = useEfeitos.getState();
        mostrar(mensagem.from, { icone: mensagem.icone, texto: mensagem.texto });
        const toque = useEfeitos.getState().tocando[mensagem.from]?.toque;
        if (toque !== undefined)
          window.setTimeout(() => esconder(mensagem.from, toque), TEMPO_DO_ICONE_MS);
        void tocarSom(mensagem.id);
        return;
      }
    }
  });
  // Já autenticado quando a ligação nasce (ex.: recarga do módulo): pede já.
  if (useChamada.getState().autenticado) pedirLista();
  return () => {
    desligar();
    if (ligacao === nova) ligacao = null;
  };
}

export const tocarEfeito = (id: string): void => {
  // Surdo não usa os efeitos (o servidor também recusa).
  if (useAudio.getState().surdo) return;
  ligacao?.canal.enviar({ type: "efeito:tocar", id });
};

export const removerEfeito = (id: string): void =>
  ligacao?.canal.enviar({ type: "efeito:remover", id });

function paraBase64(blob: Blob): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).split(",")[1] ?? "");
    leitor.onerror = () => falha(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

/** Sobe um efeito novo. Devolve o motivo quando falha, ou null se deu certo. */
export async function criarEfeito(
  audio: Blob,
  texto: string,
  icone: string,
): Promise<string | null> {
  const atual = ligacao;
  if (!atual?.canal.token) return i18n.t("effects.errors.offline");
  try {
    const resposta = await fetch(`${atual.servidor()}/efeitos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${atual.canal.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        texto,
        icone,
        // Arquivo sem tipo declarado: o decodificador reconhece pelo conteúdo.
        mime: audio.type.startsWith("audio/") ? audio.type : "audio/mpeg",
        audio: await paraBase64(audio),
      }),
    });
    if (resposta.ok) return null;
    const erro = (await resposta.json().catch(() => ({}))).erro as
      | string
      | undefined;
    if (erro) return traduzirMensagemDoServidor(erro);
    // Sem corpo: quem respondeu não é um servidor com o painel de efeitos.
    if (resposta.status === 404 || resposta.status === 503)
      return i18n.t("effects.errors.unsupported");
    return i18n.t("effects.errors.createFailed", {
      status: resposta.status,
    });
  } catch {
    return i18n.t("effects.errors.server");
  }
}
