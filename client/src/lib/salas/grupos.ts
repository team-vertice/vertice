// Grupos da barra lateral pelo canal que já existe: pede o layout ao servidor,
// guarda o que chega e manda de volta o que Dono/Administrador mudou. O cache
// local é atualizado junto, para a próxima abertura já desenhar os grupos.
import { salvarLayout, type LayoutDasSalas } from "@/lib/salas/layout";
import { useGrupos } from "@/stores/grupos";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDosGrupos {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
}

let ligacao: CanalDosGrupos | null = null;

export function ligarGrupos({ canal }: { canal: CanalDosGrupos }): () => void {
  ligacao = canal;
  const grupos = () => useGrupos.getState();
  const desligar = canal.aoReceber((mensagem) => {
    if (mensagem.type !== "sala:grupos") return;
    grupos().aplicar(mensagem.layout ?? null, Boolean(mensagem.podeEditar));
    // Cache: na próxima abertura a lista já vem com os grupos certos.
    if (mensagem.layout) salvarLayout(mensagem.layout);
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/** Pede o layout (o servidor também manda sozinho depois do login). */
export function pedirGrupos(): void {
  ligacao?.enviar({ type: "sala:grupos" });
}

/**
 * Só Dono/Administrador chama isto. A tela muda na hora (otimista) e o
 * servidor confirma distribuindo o layout limpo para todo mundo.
 */
export function salvarGrupos(layout: LayoutDasSalas): void {
  if (!useGrupos.getState().podeEditar) return;
  useGrupos.getState().definir(layout);
  salvarLayout(layout);
  ligacao?.enviar({ type: "sala:grupos:salvar", layout });
}
