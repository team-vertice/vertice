/**
 * "Get attention" effect inspired by MSN Messenger.
 *
 * Shakes an element DOM without permanently changing its transform.
 * Usage:
 *   const shake = createScreenShake();
 *   shake.shake(element);
 */
export interface ScreenShakeOptions {
  /**
 * Total duration in ms.
 */
  duration?: number;
  /**
 * Approximate maximum displacement in px.
 */
  intensity?: number;
  /**
 * Maximum rotation in degrees.
 */
  rotation?: number;
  /**
 * Interval between direction changes in ms.
 */
  stepDuration?: number;
  /**
 * Plays a short sound using Web Audio API.
 */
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
  originalTranslate: string;
  originalRotate: string;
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
      // Two short tones, reminiscent of the "tap" of attention without copying proprietary audio.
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
      // Audio may be blocked by the browser until user interaction.
    }
  }

  function stop(target?: HTMLElement): void {
    const list = target ? [target] : [...targets];
    for (const element of list) {
      const state = active.get(element);
      if (!state) continue;
      state.timeoutIds.forEach((id) => window.clearTimeout(id));
      element.style.translate = state.originalTranslate;
      element.style.rotate = state.originalRotate;
      element.classList.remove("msn-shaking");
      active.delete(element);
      targets.delete(element);
    }
  }

  function shake(target: HTMLElement, overrides: Partial<ScreenShakeOptions> = {}): void {
    // The detached stage lives in another document, so `instanceof HTMLElement`
    // (bound to this window) would reject it. nodeType is realm-agnostic.
    if (!target || target.nodeType !== 1) {
      throw new TypeError("screen-shake: target must be an HTMLElement.");
    }
    stop(target);
    const opts = { ...config, ...overrides };
    // Individual properties instead of `transform`: the browser's fullscreen
    // stylesheet forces `transform: none` on the fullscreen element, but does
    // not touch `translate`/`rotate` — so the shake remains visible there.
    const state: ActiveShake = {
      timeoutIds: [],
      originalTranslate: target.style.translate,
      originalRotate: target.style.rotate,
    };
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
        target.style.translate = state.originalTranslate;
        target.style.rotate = state.originalRotate;
        target.classList.remove("msn-shaking");
        active.delete(target);
        targets.delete(target);
        return;
      }

      // The tremor gradually decreases, like a damped response.
      const progress = elapsed / opts.duration;
      const envelope = Math.pow(1 - progress, 0.55);
      const direction = step % 2 === 0 ? 1 : -1;
      const jitterX = (Math.random() * 0.55 + 0.45) * opts.intensity * envelope;
      const jitterY = (Math.random() - 0.5) * opts.intensity * 0.5 * envelope;
      const angle = direction * opts.rotation * envelope;
      target.style.translate = `${direction * jitterX}px ${jitterY}px`;
      target.style.rotate = `${angle}deg`;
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
