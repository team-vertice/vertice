import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

export interface Dispositivo {
  id: string;
  nome: string;
}

interface Dispositivos {
  microfones: Dispositivo[];
  saidas: Dispositivo[];
}

// Chromium lists "default" and, on Windows, "communications" as if they were
// devices: they are nicknames of one of the real ones, and the panel already has "System default".
const APELIDOS = new Set(["default", "communications"]);
// Virtual devices that Vértice himself creates to capture PC sound
// (desktop/system-audio.js). Chosen as a microphone, it would transmit the audio from the
// system in place of voice.
const DO_VERTICE = /^Vertice-/;

function separar(
  aparelhos: MediaDeviceInfo[],
  tipo: MediaDeviceKind,
  rotulo: string,
): Dispositivo[] {
  return aparelhos
    .filter(
      (aparelho) =>
        aparelho.kind === tipo &&
        !APELIDOS.has(aparelho.deviceId) &&
        !DO_VERTICE.test(aparelho.label),
    )
    .map((aparelho, indice) => ({
      id: aparelho.deviceId,
      // Without microphone permission yet, the browser hides the names.
      nome: aparelho.label || `${rotulo} ${indice + 1}`,
    }));
}

/**
 * Microphones and sound outputs, updated when something is plugged in or taken out.
 */
export function useDispositivos(ativo: boolean): Dispositivos {
  const { t } = useTranslation();
  const [dispositivos, setDispositivos] = useState<Dispositivos>({
    microfones: [],
    saidas: [],
  });

  useEffect(() => {
    const midia = navigator.mediaDevices;
    if (!ativo || !midia?.enumerateDevices) return;
    let vivo = true;
    const listar = async () => {
      try {
        const aparelhos = await midia.enumerateDevices();
        if (!vivo) return;
        setDispositivos({
          microfones: separar(
            aparelhos,
            "audioinput",
            t("audio.panel.microphone"),
          ),
          saidas: separar(aparelhos, "audiooutput", t("audio.panel.output")),
        });
      } catch {
        /*
 * without access to the list: only the system default remains
 */
      }
    };
    void listar();
    midia.addEventListener("devicechange", listar);
    return () => {
      vivo = false;
      midia.removeEventListener("devicechange", listar);
    };
  }, [ativo, t]);

  return dispositivos;
}
