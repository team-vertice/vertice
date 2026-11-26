import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { getVpnBridge } from "@/lib/desktop/bridge";
import { usePingForIp } from "@/stores/vpn";
import "./VpnUi.css";

interface Props {
  /** Mesh address reported by the desktop agent; absent while unknown. */
  ip?: string | null;
}

const POP_WIDTH = 200;
const POP_HEIGHT = 108;

/**
 * Small "VPN" badge shown next to a connected name and on the stage tile.
 * Hovering (or focusing) opens a portal popover with the mesh address and the
 * measured peer ping; the address has a copy button.
 */
export function VpnBadge({ ip }: Props) {
  const { t } = useTranslation();
  const ping = usePingForIp(ip);
  const [open, setAberto] = useState(false);
  const [position, setPosicao] = useState<{ left: number; top: number } | null>(
    null,
  );
  const [copied, setCopiado] = useState(false);
  const badge = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);
  // The badge is a VPN feature: browser/mobile must not see it at all.
  const desktop = Boolean(getVpnBridge());

  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    },
    [],
  );

  const positionPopover = () => {
    const rect = badge.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.min(
      Math.max(rect.left, 8),
      Math.max(8, window.innerWidth - POP_WIDTH - 8),
    );
    const below = rect.bottom + 8 + POP_HEIGHT < window.innerHeight;
    setPosicao({
      left: left,
      top: below ? rect.bottom + 8 : Math.max(8, rect.top - 8 - POP_HEIGHT),
    });
  };

  const showPopover = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    positionPopover();
    setAberto(true);
  };

  const scheduleClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setAberto(false), 160);
  };

  const copy = async () => {
    if (!ip) return;
    try {
      await navigator.clipboard.writeText(ip);
      setCopiado(true);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => setCopiado(false), 1200);
    } catch {
      /* clipboard blocked: the text stays selectable in the popover */
    }
  };

  return (
    <>
      <span
        ref={badge}
        className="vpn-badge"
        tabIndex={0}
        data-testid="vpn-badge"
        title={t("vpn.badge.label")}
        onPointerEnter={showPopover}
        onPointerLeave={scheduleClose}
        onFocus={showPopover}
        onBlur={scheduleClose}
        onClick={(event) => {
          // Inside the participant card the click also selects the person.
          event.stopPropagation();
          if (open) setAberto(false);
          else showPopover();
        }}
      >
        <span className="vpn-badge__selo">VPN</span>
      </span>

      {open &&
        position &&
        createPortal(
          <span
            className="vpn-badge__pop"
            style={{ left: position.left, top: position.top }}
            role="tooltip"
            data-testid="vpn-badge-pop"
            onPointerEnter={() => {
              if (closeTimer.current) window.clearTimeout(closeTimer.current);
            }}
            onPointerLeave={scheduleClose}
          >
            <span className="vpn-badge__titulo">{t("vpn.badge.title")}</span>
            {desktop ? (
              <>
                <span className="vpn-badge__linha">
                  <span>{t("vpn.badge.ip")}</span>
                  <code>{ip ?? "—"}</code>
                  {ip && (
                    <button
                      type="button"
                      title={
                        copied ? t("vpn.badge.copied") : t("vpn.badge.copyIp")
                      }
                      aria-label={t("vpn.badge.copyIp")}
                      data-testid="vpn-badge-copiar"
                      onClick={() => void copy()}
                    >
                      {copied ? "✓" : <Icon name="copy" size={12} />}
                    </button>
                  )}
                </span>
                <span className="vpn-badge__linha">
                  <span>{t("vpn.badge.ping")}</span>
                  <strong
                    title={
                      ping === null ? t("vpn.badge.noPing") : `${ping} ms`
                    }
                  >
                    {ping === null ? "—" : `${ping} ms`}
                  </strong>
                </span>
              </>
            ) : (
              <span className="vpn-badge__aviso">{t("vpn.desktopOnly")}</span>
            )}
          </span>,
          document.body,
        )}
    </>
  );
}
