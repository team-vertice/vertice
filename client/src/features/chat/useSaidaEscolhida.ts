import { useEffect, type RefObject } from "react";
import { conectarMidiaDoChat } from "@/lib/audio/grafo";

/**
 * Chat media (audio and video) plays in the same graph as the call voices.
 * This way the player uses the output chosen on the panel and is not muted on another
 * device, even if the element's clock is advancing.
 */
export function useSaidaEscolhida(elemento: RefObject<HTMLMediaElement | null>): void {
  useEffect(() => {
    const midia = elemento.current;
    return midia ? conectarMidiaDoChat(midia) : undefined;
  }, [elemento]);
}
