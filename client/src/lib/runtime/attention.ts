import { useAudio } from "@/stores/audio";
import { createScreenShake } from "@/features/screenShake";
import { playNotice } from "../audio/notices";
import { detachedStageRoot } from "./stageWindow";

const SHAKE_COOLDOWN_MS = 3000;

export function createAttentionActions(dependencies: {
  hasRoom: () => boolean;
  sendShake: (peerId?: string) => boolean;
}): {
  callAttention: (peerId?: string) => boolean;
  shakeScreen: () => void;
} {
  const shake = createScreenShake({ sound: false });
  let lastShake = 0;

  // Shake what the person is actually seeing: the detached stage window, the
  // fullscreen element, or the app root.
  function shakeTarget(): HTMLElement | null {
    const detached = detachedStageRoot();
    if (detached) {
      const fullscreen = detached.ownerDocument.fullscreenElement as HTMLElement | null;
      return fullscreen ?? detached;
    }
    const fullscreen = document.fullscreenElement as HTMLElement | null;
    return fullscreen ?? document.getElementById("raiz");
  }

  function shakeScreen(): void {
    if (!useAudio.getState().receiveShake) return;
    const target = shakeTarget();
    if (target) shake.shake(target, { duration: 900, intensity: 14 });
    // The warning continues to draw attention even when the person is deafened.
    void playNotice("shake", true);
  }

  /**
 * Shakes the target card or all cards when there is no peerId.
 */
  function shakeCards(peerId?: string): void {
    const selector = peerId
      ? `[data-participante="${CSS.escape(peerId)}"]`
      : "[data-participante]";
    const documents = new Set<Document>([document]);
    const detached = detachedStageRoot();
    if (detached) documents.add(detached.ownerDocument);
    const cards: HTMLElement[] = [];
    for (const doc of documents)
      cards.push(...doc.querySelectorAll<HTMLElement>(selector));
    cards.forEach((card) =>
      shake.shake(card, { duration: 800, intensity: 7, rotation: 1.2 }),
    );
  }

  /**
 * It attracts the attention of one participant or everyone, respecting the interval.
 */
  function callAttention(peerId?: string): boolean {
    if (!dependencies.hasRoom()) return false;
    const now = Date.now();
    if (now - lastShake < SHAKE_COOLDOWN_MS) return false;
    if (!dependencies.sendShake(peerId)) return false;
    lastShake = now;
    shakeCards(peerId);
    return true;
  }

  return { callAttention, shakeScreen };
}
