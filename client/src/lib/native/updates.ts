import { isAndroidNativeApp } from "./background";

interface ListenerHandle {
  remove: () => Promise<void>;
}

interface AppUpdatePlugin {
  info(): Promise<{
    versionName?: string;
    versionCode?: number;
    canInstall?: boolean;
  }>;
  install(options: {
    url: string;
    sha512?: string;
    sha256?: string;
  }): Promise<{
    ready?: boolean;
    needsPermission?: boolean;
    error?: string;
  }>;
  openInstallSettings(): Promise<void>;
  addListener(
    event: "progress",
    listener: (data: { percentual?: number }) => void,
  ): Promise<ListenerHandle>;
}

export interface AndroidAppInfo {
  versionName?: string;
  versionCode?: number;
  canInstall?: boolean;
}

const plugin = (): AppUpdatePlugin | undefined =>
  (
    globalThis as unknown as {
      Capacitor?: { Plugins?: Record<string, unknown> };
    }
  ).Capacitor?.Plugins?.AppUpdate as AppUpdatePlugin | undefined;

export function androidUpdateAvailable(): boolean {
  return isAndroidNativeApp() && Boolean(plugin());
}

export async function androidAppInfo(): Promise<AndroidAppInfo | null> {
  const native = plugin();
  if (!isAndroidNativeApp() || !native) return null;
  try {
    return await native.info();
  } catch (error) {
    console.warn("AppUpdate.info:", error);
    return null;
  }
}

export async function installAndroidUpdate(
  url: string,
  hashes: string | { sha512?: string; sha256?: string } | undefined,
  onProgress: (percent: number) => void,
): Promise<{ needsPermission?: boolean; ready?: boolean; error?: string }> {
  const native = plugin();
  if (!isAndroidNativeApp() || !native) {
    throw new Error("AppUpdate plugin is not available");
  }
  const listener = await native.addListener("progress", (data) => {
    const percent = Number(data.percentual);
    if (Number.isFinite(percent)) onProgress(percent);
  });
  const options =
    typeof hashes === "string" ? { sha512: hashes } : (hashes ?? {});
  try {
    return await native.install({ url, ...options });
  } finally {
    await listener.remove().catch(() => undefined);
  }
}

export async function openInstallSettings(): Promise<void> {
  const native = plugin();
  if (!isAndroidNativeApp() || !native) return;
  try {
    await native.openInstallSettings();
  } catch (error) {
    console.warn("AppUpdate.openInstallSettings:", error);
  }
}
