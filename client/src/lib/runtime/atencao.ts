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
    // O aviso continua chamando atenção mesmo quando a pessoa está surda.
    void tocarAviso("shake", true);
  }

  /** Treme o card do alvo ou todos os cards quando não há peerId. */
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

  /** Chama a atenção de um participante ou de todos, respeitando o intervalo. */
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
