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

export function notificacaoNativaDisponivel(): boolean {
  return isAndroidNativeApp();
}

export async function pedirPermissaoNotificacaoNativa(): Promise<boolean> {
  if (!notificacaoNativaDisponivel()) return false;
  const native = plugin();
  if (!native) return false;
  try {
    return Boolean((await native.requestPermission()).granted);
  } catch (error) {
    console.warn("LocalNotify.requestPermission:", error);
    return false;
  }
}

export async function notificarNativo(
  titulo: string,
  corpo: string,
  codigoDaSala: string,
  som: boolean,
): Promise<boolean> {
  if (!notificacaoNativaDisponivel()) return false;
  const native = plugin();
  if (!native) return false;
  try {
    return Boolean(
      (
        await native.show({
          titulo,
          corpo,
          codigoDaSala,
          som,
        })
      ).shown,
    );
  } catch (error) {
    console.warn("LocalNotify.show:", error);
    return false;
  }
}
