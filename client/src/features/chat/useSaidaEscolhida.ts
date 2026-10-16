import { useEffect, type RefObject } from "react";
import { conectarMidiaDoChat } from "@/lib/audio/grafo";

/**
 * Mídia do chat (áudio e vídeo) toca no mesmo grafo das vozes da chamada.
 * Assim o player usa a saída escolhida no painel e não fica mudo em outro
 * dispositivo, mesmo que o relógio do elemento esteja avançando.
 */
export function useSaidaEscolhida(elemento: RefObject<HTMLMediaElement | null>): void {
  useEffect(() => {
    const midia = elemento.current;
    return midia ? conectarMidiaDoChat(midia) : undefined;
  }, [elemento]);
}
