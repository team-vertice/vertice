import { useTranslation } from "react-i18next";
import { getVpnBridge } from "@/lib/desktop/bridge";
import { entrarNaRedeDaSala } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { useVpn } from "@/stores/vpn";
import "./VpnUi.css";

/**
 * The VPN control next to the room name. It only appears when the room has an
 * active virtual LAN; clicking joins the tunnel (or leaves it when connected).
 */
export function VpnRoomButton() {
  const { t } = useTranslation();
  const room = useCall((state) => state.sala);
  const code = useVpn((state) => state.code);
  const phase = useVpn((state) => state.phase);

  // The browser/mobile has no agent: the button would only fail.
  if (!room?.vpn?.ativo || !getVpnBridge()) return null;

  const conectado = code === room.code && phase === "connected";
  const conectando = code === room.code && phase === "connecting";
  const comErro = code === room.code && phase === "error";

  const alternar = () => {
    if (conectado || conectando) useVpn.getState().limpar();
    else entrarNaRedeDaSala(room.code);
  };

  const rotulo = conectado
    ? t("vpn.button.leave")
    : conectando
      ? t("vpn.button.cancel")
      : comErro
        ? t("vpn.button.retry")
        : t("vpn.button.join");

  return (
    <button
      type="button"
      className={`vpn-button${conectado ? " is-on" : ""}${
        conectando ? " is-connecting" : ""
      }${comErro ? " is-error" : ""}`}
      data-testid="botao-vpn-sala"
      title={rotulo}
      aria-label={rotulo}
      aria-pressed={conectado}
      onClick={alternar}
    >
      <span className="vpn-button__ponto" aria-hidden="true" />
      {t("vpn.button.label")}
      <small>
        {room.vpn.conectados ?? 0}/{room.vpn.capacidade}
      </small>
    </button>
  );
}
