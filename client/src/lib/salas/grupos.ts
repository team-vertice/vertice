// Sidebar groups for the channel that already exists: requests the layout from the server,
// saves what arrives and sends back what the Owner/Administrator changed. The cache
// location is updated together, for the next opening already design the groups.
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
    // Cache: the next time you open the list, it already contains the right groups.
    if (mensagem.layout) salvarLayout(mensagem.layout);
  });
  return () => {
    desligar();
    if (ligacao === canal) ligacao = null;
  };
}

/**
 * Ask for the layout (the server also sends it itself after login).
 */
export function pedirGrupos(): void {
  ligacao?.enviar({ type: "sala:grupos" });
}

/**
 * Only Owner/Administrator calls this. The screen changes on the fly (optimistic) and the
 * server confirms by distributing the clean layout to everyone.
 */
export function salvarGrupos(layout: LayoutDasSalas): void {
  if (!useGrupos.getState().podeEditar) return;
  useGrupos.getState().definir(layout);
  salvarLayout(layout);
  ligacao?.enviar({ type: "sala:grupos:salvar", layout });
}
