/**
 * Efeito "Chamar atenção" inspirado no MSN Messenger.
 *
 * Shakeia um elemento DOM sem alterar permanentemente seu transform.
 * Uso:
 *   const shake = createScreenShake();
 *   shake.shake(element);
 */
export interface ScreenShakeOptions {
  /** Duração total em ms. */
  duration?: number;
  /** Deslocamento máximo aproximado em px. */
  intensity?: number;
  /** Rotação máxima em graus. */
  rotation?: number;
  /** Intervalo entre mudanças de direção em ms. */
  stepDuration?: number;
  /** Reproduz um som curto usando Web Audio API. */
  sound?: boolean;
}

export interface ScreenShakeController {
  shake(target: HTMLElement, overrides?: Partial<ScreenShakeOptions>): void;
  stop(target?: HTMLElement): void;
  destroy(): void;
}

const defaults: Required<ScreenShakeOptions> = {
  duration: 650,
  intensity: 9,
  rotation: 0.6,
  stepDuration: 45,
  sound: true,
};

type ActiveShake = {
  timeoutIds: number[];
  originalTransform: string;
};

export function createScreenShake(options: ScreenShakeOptions = {}): ScreenShakeController {
  const config = { ...defaults, ...options };
  const active = new WeakMap<HTMLElement, ActiveShake>();
  const targets = new Set<HTMLElement>();

  function playSound(): void {
    if (!config.sound || typeof window === "undefined") return;
    try {
      const AudioContextClass = window.AudioContext
        ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const start = ctx.currentTime;
      // Dois tons curtos, lembrando o "toque" de atenção sem copiar áudio proprietário.
      [740, 520, 740].forEach((frequency, index) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        const at = start + index * 0.085;
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.08, at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start(at);
        oscillator.stop(at + 0.075);
      });
      window.setTimeout(() => void ctx.close(), 600);
    } catch {
      // Áudio pode ser bloqueado pelo navegador até haver interação do usuário.
    }
  }

  function stop(target?: HTMLElement): void {
    const list = target ? [target] : [...targets];
    for (const element of list) {
      const state = active.get(element);
      if (!state) continue;
      state.timeoutIds.forEach((id) => window.clearTimeout(id));
      element.style.transform = state.originalTransform;
      element.classList.remove("msn-shaking");
      active.delete(element);
      targets.delete(element);
    }
  }

  function shake(target: HTMLElement, overrides: Partial<ScreenShakeOptions> = {}): void {
    if (!(target instanceof HTMLElement)) {
      throw new TypeError("screen-shake: target precisa ser um HTMLElement.");
    }
    stop(target);
    const opts = { ...config, ...overrides };
    const originalTransform = target.style.transform;
    const state: ActiveShake = { timeoutIds: [], originalTransform };
    active.set(target, state);
    targets.add(target);
    target.classList.add("msn-shaking");
    playSound();

    const startedAt = performance.now();
    let step = 0;

    const tick = () => {
      if (active.get(target) !== state) return;
      const elapsed = performance.now() - startedAt;
      if (elapsed >= opts.duration) {
        target.style.transform = originalTransform;
        target.classList.remove("msn-shaking");
        active.delete(target);
        targets.delete(target);
        return;
      }

      // O tremor diminui gradualmente, como uma resposta amortecida.
      const progress = elapsed / opts.duration;
      const envelope = Math.pow(1 - progress, 0.55);
      const direction = step % 2 === 0 ? 1 : -1;
      const jitterX = (Math.random() * 0.55 + 0.45) * opts.intensity * envelope;
      const jitterY = (Math.random() - 0.5) * opts.intensity * 0.5 * envelope;
      const angle = direction * opts.rotation * envelope;
      target.style.transform =
        `${originalTransform ? `${originalTransform} ` : ""}translate(${direction * jitterX}px, ${jitterY}px) rotate(${angle}deg)`;
      step += 1;
      state.timeoutIds.push(window.setTimeout(tick, opts.stepDuration));
    };

    tick();
  }

  return {
    shake,
    stop,
    destroy() {
      stop();
    },
  };
}

export default createScreenShake;
