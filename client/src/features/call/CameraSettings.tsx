import "@/components/Panel.css";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { IoSettingsOutline } from "react-icons/io5";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";
import {
  listCameras,
  selectCamera,
  selectCameraQuality,
} from "@/lib/runtime";
import {
  availableQualities,
  qualityLabel,
  type CameraQuality,
} from "@/lib/webrtc/camera-quality";
import { useCamera } from "@/stores/camera";

const qualityValue = (quality: CameraQuality): string =>
  `${quality.height}x${quality.fps}`;

function qualityFromValue(value: string): CameraQuality | null {
  const [height, fps] = value.split("x").map(Number);
  if (!height || !fps) return null;
  return { height, fps };
}

/**
 * Gear on the local camera card: choose the camera and the quality it supports.
 *
 * The quality list comes from `track.getCapabilities()`, so a 480p camera does
 * not offer 1080p and a 30 fps camera does not offer 60 fps.
 */
export function CameraSettings() {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const devices = useCamera((state) => state.devices);
  const deviceId = useCamera((state) => state.deviceId);
  const quality = useCamera((state) => state.quality);
  const capabilities = useCamera((state) => state.capabilities);

  // Stable on purpose: the popover focuses the first field only when it opens.
  // If this changes on every quality update, the focus jumps back to the device
  // selector and the open quality dropdown closes.
  const close = useCallback(() => setAnchor(null), []);

  useEffect(() => {
    if (!anchor) return;
    void listCameras();
    const media = navigator.mediaDevices;
    if (!media?.addEventListener) return;
    const update = () => void listCameras();
    media.addEventListener("devicechange", update);
    return () => media.removeEventListener("devicechange", update);
  }, [anchor]);

  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    if (anchor) {
      setAnchor(null);
      return;
    }
    setAnchor(event.currentTarget.getBoundingClientRect());
  };

  return (
    <>
      <button
        type="button"
        className="participant-camera-settings"
        title={t("call.camera.settings")}
        aria-label={t("call.camera.settings")}
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        data-testid="camera-settings"
        onClick={toggle}
      >
        <IoSettingsOutline size="14px" />
      </button>
      {anchor ? (
        <CameraPopover
          anchor={anchor}
          devices={devices}
          deviceId={deviceId}
          quality={quality}
          capabilities={capabilities}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function CameraPopover({
  anchor,
  devices,
  deviceId,
  quality,
  capabilities,
  onClose,
}: {
  anchor: DOMRect;
  devices: { id: string; name: string }[];
  deviceId: string;
  quality: CameraQuality;
  capabilities: { maxWidth: number; maxHeight: number; maxFps: number } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const first = useRef<HTMLSelectElement>(null);
  const { painel: panel, estilo } = useFloatingPanel<HTMLDivElement>(
    anchor,
    onClose,
    capabilities,
  );

  useEffect(() => {
    first.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const currentDevice = devices.some((item) => item.id === deviceId)
    ? deviceId
    : "";

  const options = availableQualities(capabilities);
  if (
    !options.some(
      (item) => item.height === quality.height && item.fps === quality.fps,
    )
  )
    options.push(quality);

  return createPortal(
    <div
      ref={panel}
      className="floating-panel camera-settings-popover"
      role="dialog"
      aria-label={t("call.camera.settings")}
      style={estilo}
      data-testid="camera-settings-popover"
    >
      <h3>{t("call.camera.title")}</h3>
      <label className="panel-select">
        <span>{t("call.camera.device")}</span>
        <select
          ref={first}
          value={currentDevice}
          data-testid="camera-device"
          onChange={(event) => void selectCamera(event.target.value)}
        >
          <option value="">{t("call.camera.systemDefault")}</option>
          {devices.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="panel-select">
        <span>{t("call.camera.quality")}</span>
        <select
          value={qualityValue(quality)}
          data-testid="camera-quality"
          onChange={(event) => {
            const selected = qualityFromValue(event.target.value);
            if (selected) void selectCameraQuality(selected);
          }}
        >
          {options.map((item) => (
            <option
              key={qualityValue(item)}
              value={qualityValue(item)}
            >
              {qualityLabel(item)}
            </option>
          ))}
        </select>
      </label>
      {capabilities ? (
        <p className="panel-note" data-testid="camera-limits">
          {t("call.camera.qualityNote", {
            largura: capabilities.maxWidth,
            altura: capabilities.maxHeight,
            fps: capabilities.maxFps,
          })}
        </p>
      ) : null}
    </div>,
    document.body,
  );
}
