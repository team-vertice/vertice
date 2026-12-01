import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

export interface Device {
  id: string;
  name: string;
}

interface Devices {
  microphones: Device[];
  outputs: Device[];
}

// Chromium lists "default" and, on Windows, "communications" as if they were
// devices: they are nicknames of one of the real ones, and the panel already has "System default".
const ALIASES = new Set(["default", "communications"]);
// Virtual devices that Vértice itself creates to capture PC sound
// (desktop/system-audio.js). Chosen as a microphone, it would transmit the audio from the
// system in place of voice.
const VERTICE_DEVICE = /^Vertice-/;

function splitDevices(
  devices: MediaDeviceInfo[],
  kind: MediaDeviceKind,
  label: string,
): Device[] {
  return devices
    .filter(
      (device) =>
        device.kind === kind &&
        !ALIASES.has(device.deviceId) &&
        !VERTICE_DEVICE.test(device.label),
    )
    .map((device, index) => ({
      id: device.deviceId,
      // Without microphone permission yet, the browser hides the names.
      name: device.label || `${label} ${index + 1}`,
    }));
}

/**
 * Microphones and sound outputs, updated when something is plugged in or taken out.
 */
export function useDevices(active: boolean): Devices {
  const { t } = useTranslation();
  const [devices, setDevices] = useState<Devices>({
    microphones: [],
    outputs: [],
  });

  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!active || !media?.enumerateDevices) return;
    let alive = true;
    const refresh = async () => {
      try {
        const devices = await media.enumerateDevices();
        if (!alive) return;
        setDevices({
          microphones: splitDevices(
            devices,
            "audioinput",
            t("audio.panel.microphone"),
          ),
          outputs: splitDevices(devices, "audiooutput", t("audio.panel.output")),
        });
      } catch {
        /*
 * without access to the list: only the system default remains
 */
      }
    };
    void refresh();
    media.addEventListener("devicechange", refresh);
    return () => {
      alive = false;
      media.removeEventListener("devicechange", refresh);
    };
  }, [active, t]);

  return devices;
}
