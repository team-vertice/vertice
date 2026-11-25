interface BackgroundCallPlugin {
  start(): Promise<{ active?: boolean }>;
  stop(): Promise<{ active?: boolean }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: Record<string, unknown>;
}

const capacitor = (): CapacitorGlobal | undefined =>
  (globalThis as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;

const plugin = (): BackgroundCallPlugin | undefined =>
  capacitor()?.Plugins?.BackgroundCall as BackgroundCallPlugin | undefined;

/** The Capacitor shell is Android-only for now. */
export const isAndroidNativeApp = (): boolean => {
  const cap = capacitor();
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === "android");
};

/**
 * Keeps the Android call in a foreground service while the app is in the
 * background. In the browser and on the desktop this is a no-op.
 *
 * The global Capacitor object is read at call time: in some launches the
 * native bridge finishes after the first React effect, and the imported object
 * would still look like a web runtime.
 */
export async function keepNativeCall(active: boolean): Promise<void> {
  if (!isAndroidNativeApp()) return;
  const native = plugin();
  if (!native) return;
  try {
    await (active ? native.start() : native.stop());
  } catch (error) {
    console.warn("BackgroundCall:", error);
  }
}
