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

export interface InfoDoAppAndroid {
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

export function atualizacaoAndroidDisponivel(): boolean {
  return isAndroidNativeApp() && Boolean(plugin());
}

export async function infoDoAppAndroid(): Promise<InfoDoAppAndroid | null> {
  const native = plugin();
  if (!isAndroidNativeApp() || !native) return null;
  try {
    return await native.info();
  } catch (error) {
    console.warn("AppUpdate.info:", error);
    return null;
  }
}

export async function instalarAtualizacaoAndroid(
  url: string,
  sha512: string | undefined,
  aoProgredir: (percentual: number) => void,
): Promise<{ needsPermission?: boolean; ready?: boolean; error?: string }> {
  const native = plugin();
  if (!isAndroidNativeApp() || !native) {
    throw new Error("AppUpdate plugin is not available");
  }
  const listener = await native.addListener("progress", (data) => {
    const percentual = Number(data.percentual);
    if (Number.isFinite(percentual)) aoProgredir(percentual);
  });
  try {
    return await native.install({ url, sha512 });
  } finally {
    await listener.remove().catch(() => undefined);
  }
}

export async function abrirConfiguracoesDeInstalacao(): Promise<void> {
  const native = plugin();
  if (!isAndroidNativeApp() || !native) return;
  try {
    await native.openInstallSettings();
  } catch (error) {
    console.warn("AppUpdate.openInstallSettings:", error);
  }
}
