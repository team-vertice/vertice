import { useEffect } from "react";
import { ACOES_DE_ATALHO, atalhoDoEvento, type AcaoDeAtalho } from "@/lib/atalhos/atalhos";
import { obterPonte } from "@/lib/desktop/ponte";
import { useAtalhos } from "@/stores/atalhos";

/**
 * Links the chosen keys to actions. On the desktop, shortcuts are global —
 * are valid with the app in the background, registered by the main process. No
 * browser, with only the page in focus. In both cases, the key is not taken: it
 * continues with normal function and the action happens together. Who says what each action does is who
 * flame: this hook knows neither microphone nor audio.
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
      // Without preventDefault: the key continues doing what it does (the M spells M
      // in chat) and the action happens together, just like on the desktop.
      executar(acao);
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [atalhos, ligados, executar]);
}
