import { useEffect } from "react";
import { ACOES_DE_ATALHO, atalhoDoEvento, type AcaoDeAtalho } from "@/lib/atalhos/atalhos";
import { obterPonte } from "@/lib/desktop/ponte";
import { useAtalhos } from "@/stores/atalhos";

/**
 * Liga as teclas escolhidas às ações. No desktop os atalhos são globais —
 * valem com o app em segundo plano, registrados pelo processo principal. No
 * navegador, só com a página em foco. Nos dois, a tecla não é tomada: ela
 * continua com a função normal e a ação acontece junto. Quem diz o que cada ação faz é quem
 * chama: este hook não conhece microfone nem áudio.
 */
export function useAtalhosDeTeclado(
  executar: (acao: AcaoDeAtalho) => void,
  ativo: boolean,
): void {
  const atalhos = useAtalhos((estado) => estado.atalhos);
  const capturando = useAtalhos((estado) => estado.capturando);
  const ligados = ativo && !capturando;

  useEffect(() => {
    const ponte = obterPonte();
    if (ponte?.definirAtalhos && ponte.aoAtalho) {
      const pedido = ligados
        ? atalhos
        : Object.fromEntries(ACOES_DE_ATALHO.map((acao) => [acao, null]));
      void ponte.definirAtalhos(pedido).then((resposta) =>
        useAtalhos.getState().definirRecusados(resposta?.recusados ?? {}),
      );
      const parar = ponte.aoAtalho((acao) => {
        if ((ACOES_DE_ATALHO as readonly string[]).includes(acao)) executar(acao as AcaoDeAtalho);
      });
      return parar;
    }
    if (!ligados) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      const apertado = atalhoDoEvento(evento);
      if (!apertado) return;
      const acao = (Object.keys(atalhos) as AcaoDeAtalho[]).find((a) => atalhos[a] === apertado);
      if (!acao) return;
      // Sem preventDefault: a tecla continua fazendo o que faz (o M digita M
      // no chat) e a ação acontece junto, igual ao desktop.
      executar(acao);
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [atalhos, ligados, executar]);
}
