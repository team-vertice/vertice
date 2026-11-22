import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { getVpnBridge } from "@/lib/desktop/bridge";
import { usePingDoIp } from "@/stores/vpn";
import "./VpnUi.css";

interface Props {
  /** Mesh address reported by the desktop agent; absent while unknown. */
  ip?: string | null;
}

const LARGURA_DO_POP = 200;
const ALTURA_DO_POP = 108;

/**
 * Small "VPN" badge shown next to a connected name and on the stage tile.
 * Hovering (or focusing) opens a portal popover with the mesh address and the
 * measured peer ping; the address has a copy button.
 */
export function VpnBadge({ ip }: Props) {
  const { t } = useTranslation();
  const ping = usePingDoIp(ip);
  const [aberto, setAberto] = useState(false);
  const [posicao, setPosicao] = useState<{ left: number; top: number } | null>(
    null,
  );
  const [copiado, setCopiado] = useState(false);
  const selo = useRef<HTMLSpanElement>(null);
  const fechar = useRef<number | null>(null);
  const sumir = useRef<number | null>(null);
  // The badge is a VPN feature: browser/mobile must not see it at all.
  const desktop = Boolean(getVpnBridge());

  useEffect(
    () => () => {
      if (fechar.current) window.clearTimeout(fechar.current);
      if (sumir.current) window.clearTimeout(sumir.current);
    },
    [],
  );

  const posicionar = () => {
    const rect = selo.current?.getBoundingClientRect();
    if (!rect) return;
    const esquerda = Math.min(
      Math.max(rect.left, 8),
      Math.max(8, window.innerWidth - LARGURA_DO_POP - 8),
    );
    const abaixo = rect.bottom + 8 + ALTURA_DO_POP < window.innerHeight;
    setPosicao({
      left: esquerda,
      top: abaixo ? rect.bottom + 8 : Math.max(8, rect.top - 8 - ALTURA_DO_POP),
    });
  };

  const abrir = () => {
    if (fechar.current) window.clearTimeout(fechar.current);
    posicionar();
    setAberto(true);
  };

  const agendarFechar = () => {
    if (fechar.current) window.clearTimeout(fechar.current);
    fechar.current = window.setTimeout(() => setAberto(false), 160);
  };

  const copiar = async () => {
    if (!ip) return;
    try {
      await navigator.clipboard.writeText(ip);
      setCopiado(true);
      if (sumir.current) window.clearTimeout(sumir.current);
      sumir.current = window.setTimeout(() => setCopiado(false), 1200);
    } catch {
      /* clipboard blocked: the text stays selectable in the popover */
    }
  };

  return (
    <>
      <span
        ref={selo}
        className="vpn-badge"
        tabIndex={0}
        data-testid="vpn-badge"
        title={t("vpn.badge.label")}
        onPointerEnter={abrir}
        onPointerLeave={agendarFechar}
        onFocus={abrir}
        onBlur={agendarFechar}
        onClick={(evento) => {
          // Inside the participant card the click also selects the person.
          evento.stopPropagation();
          if (aberto) setAberto(false);
          else abrir();
        }}
      >
        <span className="vpn-badge__selo">
          <i aria-hidden="true" />
          VPN
        </span>
      </span>

      {aberto &&
        posicao &&
        createPortal(
          <span
            className="vpn-badge__pop"
            style={{ left: posicao.left, top: posicao.top }}
            role="tooltip"
            data-testid="vpn-badge-pop"
            onPointerEnter={() => {
              if (fechar.current) window.clearTimeout(fechar.current);
            }}
            onPointerLeave={agendarFechar}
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
                        copiado ? t("vpn.badge.copied") : t("vpn.badge.copyIp")
                      }
                      aria-label={t("vpn.badge.copyIp")}
                      data-testid="vpn-badge-copiar"
                      onClick={() => void copiar()}
                    >
                      {copiado ? "✓" : <Icone nome="copiar" tamanho={12} />}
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
