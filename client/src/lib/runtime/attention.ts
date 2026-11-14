import { useAudio } from "@/stores/audio";
import { createScreenShake } from "@/features/screenShake";
import { tocarAviso } from "../audio/notices";
import { raizDoPalcoDestacado } from "./stageWindow";

const ESPERA_DO_SHAKE_MS = 3000;

export function createAttentionActions(dependencias: {
  temSala: () => boolean;
  enviarShake: (peerId?: string) => boolean;
}): {
  chamarAtencao: (peerId?: string) => boolean;
  tremerATela: () => void;
} {
  const tremor = createScreenShake({ sound: false });
  let ultimoShake = 0;

  // Shake what the person is actually seeing: the detached stage window, the
  // fullscreen element, or the app root.
  function alvoDoTremor(): HTMLElement | null {
    const destacada = raizDoPalcoDestacado();
    if (destacada) {
      const cheio = destacada.ownerDocument.fullscreenElement as HTMLElement | null;
      return cheio ?? destacada;
    }
    const cheio = document.fullscreenElement as HTMLElement | null;
    return cheio ?? document.getElementById("raiz");
  }

  function tremerATela(): void {
    if (!useAudio.getState().receberShake) return;
    const alvo = alvoDoTremor();
    if (alvo) tremor.shake(alvo, { duration: 900, intensity: 14 });
    // The warning continues to draw attention even when the person is deafened.
    void tocarAviso("shake", true);
  }

  /**
 * Shakes the target card or all cards when there is no peerId.
 */
  function tremerCartoes(peerId?: string): void {
    const seletor = peerId
      ? `[data-participante="${CSS.escape(peerId)}"]`
      : "[data-participante]";
    const documentos = new Set<Document>([document]);
    const destacada = raizDoPalcoDestacado();
    if (destacada) documentos.add(destacada.ownerDocument);
    const cartoes: HTMLElement[] = [];
    for (const doc of documentos)
      cartoes.push(...doc.querySelectorAll<HTMLElement>(seletor));
    cartoes.forEach((cartao) =>
      tremor.shake(cartao, { duration: 800, intensity: 7, rotation: 1.2 }),
    );
  }

  /**
 * It attracts the attention of one participant or everyone, respecting the interval.
 */
  function chamarAtencao(peerId?: string): boolean {
    if (!dependencias.temSala()) return false;
    const now = Date.now();
    if (now - ultimoShake < ESPERA_DO_SHAKE_MS) return false;
    if (!dependencias.enviarShake(peerId)) return false;
    ultimoShake = now;
    tremerCartoes(peerId);
    return true;
  }

  return { chamarAtencao, tremerATela };
}
