import { isAndroidNativeApp } from "./background";

interface LocalNotifyPlugin {
  requestPermission(): Promise<{ granted?: boolean }>;
  show(options: {
    titulo: string;
    corpo: string;
    codigoDaSala?: string;
    som?: boolean;
  }): Promise<{ shown?: boolean }>;
}

const plugin = (): LocalNotifyPlugin | undefined =>
  (
    globalThis as unknown as {
      Capacitor?: { Plugins?: Record<string, unknown> };
    }
  ).Capacitor?.Plugins?.LocalNotify as LocalNotifyPlugin | undefined;

export function nativeNotificationsAvailable(): boolean {
  return isAndroidNativeApp();
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!nativeNotificationsAvailable()) return false;
  const native = plugin();
  if (!native) return false;
  try {
    return Boolean((await native.requestPermission()).granted);
  } catch (error) {
    console.warn("LocalNotify.requestPermission:", error);
    return false;
  }
}

export async function notifyNative(
  title: string,
  body: string,
  roomCode: string,
  sound: boolean,
): Promise<boolean> {
  if (!nativeNotificationsAvailable()) return false;
  const native = plugin();
  if (!native) return false;
  try {
    return Boolean(
      (
        await native.show({
          titulo: title,
          corpo: body,
          codigoDaSala: roomCode,
          som: sound,
        })
      ).shown,
    );
  } catch (error) {
    console.warn("LocalNotify.show:", error);
    return false;
  }
}
