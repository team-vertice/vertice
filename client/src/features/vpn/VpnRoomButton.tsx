import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getVpnBridge } from "@/lib/desktop/bridge";
import { joinRoomNetwork } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { useVpn } from "@/stores/vpn";
import "./VpnUi.css";

/**
 * The VPN control next to the room name. It only appears when the room has an
 * active virtual LAN; clicking joins the tunnel (or leaves it when connected).
 */
export function VpnRoomButton() {
  const { t } = useTranslation();
  const room = useCall((state) => state.room);
  const code = useVpn((state) => state.code);
  const phase = useVpn((state) => state.phase);
  const error = useVpn((state) => state.error);
  // `disponivel()` reports whether the platform bundle actually carries the
  // agent (macOS, Windows ARM64, Linux 32-bit). Hiding it beats offering a
  // tunnel that can never start.
  const [installed, setInstalled] = useState<boolean | null>(null);
  const active = Boolean(room?.vpn?.enabled);

  useEffect(() => {
    const api = getVpnBridge();
    if (!api || !active) return;
    let alive = true;
    void (api.disponivel?.() ?? Promise.resolve(true))
      .then((exists) => {
        if (alive) setInstalled(Boolean(exists));
      })
      .catch(() => {
        if (alive) setInstalled(false);
      });
    return () => {
      alive = false;
    };
  }, [active]);

  // The browser/mobile has no agent: the button would only fail.
  if (!room?.vpn?.enabled || !getVpnBridge() || installed === false) return null;

  const connected = code === room.code && phase === "connected";
  const connecting = code === room.code && phase === "connecting";
  const hasError = code === room.code && phase === "error";

  const toggle = () => {
    if (connected || connecting) useVpn.getState().clear();
    else joinRoomNetwork(room.code);
  };

  const label = connected
    ? t("vpn.button.leave")
    : connecting
      ? t("vpn.button.cancel")
      : hasError
        ? t("vpn.button.retry")
        : t("vpn.button.join");
  // The store can carry a dynamic i18n key from the agent (vpn.networkFlapping,
  // vpn.windowsArm, ...); the typed `t` only accepts the literal catalog keys.
  const description =
    hasError && error ? (t as (key: string) => string)(error) : label;

  return (
    <button
      type="button"
      className={`vpn-button${connected ? " is-on" : ""}${
        connecting ? " is-connecting" : ""
      }${hasError ? " is-error" : ""}`}
      data-testid="room-vpn-button"
      title={description}
      aria-label={description}
      aria-pressed={connected}
      onClick={toggle}
    >
      {t("vpn.button.label")}
      <small>
        {room.vpn.connected ?? 0}/{room.vpn.capacity}
      </small>
    </button>
  );
}
