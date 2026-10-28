import { useAudio } from "@/stores/audio";
import { createScreenShake } from "@/features/screenShake";
import { tocarAviso } from "../audio/avisos";

const ESPERA_DO_SHAKE_MS = 3000;

export function criarAcoesDeAtencao(dependencias: {
  temSala: () => boolean;
  enviarShake: (peerId?: string) => boolean;
}): {
  chamarAtencao: (peerId?: string) => boolean;
  tremerATela: () => void;
} {
  const tremor = createScreenShake({ sound: false });
  let ultimoShake = 0;

  function tremerATela(): void {
    if (!useAudio.getState().receberShake) return;
    const alvo = document.getElementById("raiz");
    if (alvo) tremor.shake(alvo, { duration: 900, intensity: 14 });
    // The warning continues to draw attention even when the person is deafened.
    void tocarAviso("shake", true);
  }

  /**
 * Shakes the target card or all cards when there is no peerId.
 */
  function tremerCartoes(peerId?: string): void {
    const cartoes = peerId
      ? document.querySelectorAll<HTMLElement>(
          `[data-participante="${CSS.escape(peerId)}"]`,
        )
      : document.querySelectorAll<HTMLElement>("[data-participante]");
    cartoes.forEach((cartao) =>
      tremor.shake(cartao, { duration: 800, intensity: 7, rotation: 1.2 }),
    );
  }

  /**
 * It attracts the attention of one participant or everyone, respecting the interval.
 */
  function chamarAtencao(peerId?: string): boolean {
    if (!dependencias.temSala()) return false;
    const agora = Date.now();
    if (agora - ultimoShake < ESPERA_DO_SHAKE_MS) return false;
    if (!dependencias.enviarShake(peerId)) return false;
    ultimoShake = agora;
    tremerCartoes(peerId);
    return true;
  }

  return { chamarAtencao, tremerATela };
}
