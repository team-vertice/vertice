import { useTranslation } from "react-i18next";
import { MicIcon } from "@/components/Icons/mic";
import { PhoneIcon } from "@/components/Icons/phone";
import {
  abrirSeletorDeTela,
  alternarMicrofone,
  alternarSurdez,
  iniciarTransmissao,
  pararTransmissao,
  sairDaSala,
} from "@/lib/runtime";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useTransmissao } from "@/stores/transmissao";
import { GiMusicalNotes } from "react-icons/gi";
import { IoSettingsOutline } from "react-icons/io5";

interface Props {
  ajustesAbertos: boolean;
  aoAlternarAjustes: (ancora: DOMRect) => void;
  efeitosAbertos?: boolean;
  aoAlternarEfeitos?: (ancora: DOMRect) => void;
}

const situacoes = {
  conectando: "call.status.connecting",
  conectado: "call.status.connected",
  reconectando: "call.status.reconnecting",
  "sem-conexao": "call.status.offline",
} as const;

export function ControlesDaChamada({
  ajustesAbertos,
  aoAlternarAjustes,
  efeitosAbertos = false,
  aoAlternarEfeitos,
}: Props) {
  const { t } = useTranslation();
  const { mudo, surdo } = useAudio();
  const { situacao, sala } = useChamada();
  const compartilhando = useTransmissao((estado) => estado.compartilhando);

  const alternarTela = async () => {
    if (compartilhando) return pararTransmissao();
    // In the browser, the selector is that of Chrome itself; on the desktop we open ours.
    if (await abrirSeletorDeTela()) await iniciarTransmissao();
  };

  return (
    <footer className="call-controls">
      <div className="voice-status">
        <span className="signal-bars">
          <i />
          <i />
          <i />
          <i />
        </span>
        <div>
          <strong data-testid="situacao">{t(situacoes[situacao])}</strong>
          <span data-testid="detalhe-da-situacao">
            {surdo
              ? t("call.controls.allMuted")
              : mudo
                ? t("call.controls.micOff")
                : t("call.controls.micOn")}
          </span>
        </div>
      </div>

      <div className="control-actions">
        {aoAlternarEfeitos && (
          <button
            className="control-button round subtle"
            title={t("call.controls.soundEffects")}
            aria-label={t("call.controls.soundEffects")}
            aria-expanded={efeitosAbertos}
            data-testid="botao-efeitos"
            onClick={(evento) =>
              aoAlternarEfeitos(evento.currentTarget.getBoundingClientRect())
            }
          >
            <GiMusicalNotes size="18px" />
          </button>
        )}
        <div className="control-group">
          <button
            className={`control-button round ${mudo ? "is-off" : ""}`}
            title={
              mudo ? t("call.controls.unmuteMic") : t("call.controls.muteMic")
            }
            aria-label={
              mudo ? t("call.controls.unmuteMic") : t("call.controls.muteMic")
            }
            aria-pressed={mudo}
            data-testid="botao-microfone"
            onClick={() => void alternarMicrofone()}
          >
            <span className="control-icon">
              <MicIcon isMuted={mudo} />
            </span>
          </button>

          <button
            className={`control-button round ${surdo ? "is-off" : ""}`}
            title={
              surdo
                ? t("call.controls.undeafen")
                : t("call.controls.deafen")
            }
            aria-label={
              surdo
                ? t("call.controls.undeafen")
                : t("call.controls.deafen")
            }
            aria-pressed={surdo}
            data-testid="botao-surdez"
            onClick={() => void alternarSurdez()}
          >
            <span className="control-icon">
              <PhoneIcon isMuted={surdo} />
            </span>
          </button>
          <button
            className="control-button round subtle"
            title={t("call.controls.audioSettings")}
            aria-label={t("call.controls.audioSettings")}
            aria-expanded={ajustesAbertos}
            data-testid="botao-ajustes-de-audio"
            onClick={(evento) =>
              aoAlternarAjustes(evento.currentTarget.getBoundingClientRect())
            }
            style={{ height: "15px", width: "15px" }}
          >
            <IoSettingsOutline fontSize="20px" />
          </button>
        </div>

        <button
          className={`control-button round screen-button ${compartilhando ? "active" : ""}`}
          title={
            compartilhando
              ? t("call.controls.stopSharing")
              : t("call.controls.shareScreen")
          }
          aria-label={
            compartilhando
              ? t("call.controls.stopSharing")
              : t("call.controls.shareScreen")
          }
          aria-pressed={compartilhando}
          disabled={!sala}
          data-testid="botao-tela"
          onClick={() => void alternarTela()}
        >
          <span className="control-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect
                className="glyph"
                x="3"
                y="4"
                width="18"
                height="12.5"
                rx="2"
              />
              <path className="glyph" d="M8.5 20.5h7M12 16.5v4" />
              {compartilhando ? (
                <path className="glyph" d="M9.5 8.5h5v5h-5z" />
              ) : (
                <path className="glyph" d="M12 12.5V7.8m0 0-2 2m2-2 2 2" />
              )}
            </svg>
          </span>
        </button>

        <button
          className="control-button round danger"
          title={t("call.controls.leave")}
          aria-label={t("call.controls.leave")}
          disabled={!sala}
          data-testid="botao-sair"
          onClick={sairDaSala}
          style={{ width: "100px", borderRadius: "30px", gap: "8px" }}
        >
          <text className="glyph">{t("call.controls.hangUp")}</text>
          <span className="control-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                className="glyph"
                d="M4.2 13.4c4.3-4.2 11.3-4.2 15.6 0l-1.7 2.6-3.2-1.1v-2.3a11 11 0 0 0-5.8 0v2.3l-3.2 1.1-1.7-2.6Z"
              />
            </svg>
          </span>
        </button>
      </div>
    </footer>
  );
}
