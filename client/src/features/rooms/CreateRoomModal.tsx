import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import "./CreateRoomModal.css";
import { Modal } from "@/components/Modal";
import { createRoom } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { isMobileDevice } from "@/lib/device";

interface Props {
  open: boolean;
  onClose: () => void;
}

const MIN_PASSWORD_LENGTH = 4;
const MAX_NAME_LENGTH = 40;

export function CreateRoomModal({ open, onClose }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [type, setType] = useState<"voz" | "texto">("voz");
  const [code, setCode] = useState("");
  const [withPassword, setWithPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [temporary, setTemporary] = useState(false);
  const [vpnActive, setVpnActive] = useState(false);
  const [vpnCapacity, setVpnCapacity] = useState(8);
  // Guest has no account to manage the room later: the server creates it
  // temporarily anyway, so the box is already locked. A local account can
  // choose, just like an account on the published server.
  const mode = useCall((state) => state.mode);
  const vpnAvailable = useCall((state) => state.vpnAvailable);
  const account = useCall((state) => state.account);
  const alwaysTemporary = !account;
  // Text room is a channel and does not disappear when emptied: it stays until it is deleted. As
  // guest cannot delete, creating text room requires account (in local mode
  // it only lives as long as the server is up).
  const canUseText = mode === "local" || account;
  const effectiveTemporary =
    type === "texto" ? false : temporary || alwaysTemporary;

  const tooShort = withPassword && password.length > 0 && password.length < MIN_PASSWORD_LENGTH;

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (withPassword && password.length < MIN_PASSWORD_LENGTH) return;
    createRoom({
      name: name.trim() || undefined,
      type: type,
      code: code.trim() || undefined,
      password: withPassword ? password : undefined,
      temporary: effectiveTemporary,
      vpn:
        type === "voz" && vpnActive
          ? { active: true, capacity: vpnCapacity }
          : undefined,
    });
    setName("");
    setType("voz");
    setCode("");
    setPassword("");
    setWithPassword(false);
    setTemporary(false);
    setVpnActive(false);
    setVpnCapacity(8);
    onClose();
  };

  return (
    <Modal
      title={t("rooms.create.title")}
      eyebrow={t("rooms.create.eyebrow")}
      description={t("rooms.create.description")}
      open={open}
      onClose={onClose}
      testId="modal-create-room"
    >
      <form onSubmit={create}>
        <label htmlFor="nomeDaSala">{t("rooms.create.name")}</label>
        <input
          id="nomeDaSala"
          maxLength={MAX_NAME_LENGTH}
          autoFocus
          autoComplete="off"
          placeholder={t("rooms.create.namePlaceholder")}
          value={name}
          data-testid="nome-da-nova-sala"
          onChange={(event) => setName(event.target.value)}
        />

        <span className="create-room__label">{t("rooms.create.type")}</span>
        <div
          className="room-type"
          role="radiogroup"
          aria-label={t("rooms.create.typeAria")}
        >
          <button
            type="button"
            role="radio"
            aria-checked={type === "voz"}
            className={type === "voz" ? "is-active" : ""}
            data-testid="sala-tipo-voz"
            onClick={() => setType("voz")}
          >
            <span aria-hidden="true">🎙</span>
            <b>{t("rooms.create.voice")}</b>
            <small>{t("rooms.create.voiceDetail")}</small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={type === "texto"}
            className={type === "texto" ? "is-active" : ""}
            disabled={!canUseText}
            title={
              canUseText ? undefined : t("rooms.create.textRequiresAccount")
            }
            data-testid="sala-tipo-texto"
            onClick={() => canUseText && setType("texto")}
          >
            <span aria-hidden="true">💬</span>
            <b>{t("rooms.create.text")}</b>
            <small>
              {canUseText
                ? t("rooms.create.textDetail")
                : t("rooms.create.textNeedsAccount")}
            </small>
          </button>
        </div>

        {type === "voz" &&
          vpnAvailable &&
          Boolean(window.vertice?.vpn) &&
          !isMobileDevice() && (
          <>
            <label className="panel-check">
              <input
                type="checkbox"
                checked={vpnActive}
                data-testid="sala-vpn"
                onChange={(event) => setVpnActive(event.target.checked)}
              />
              <span>
                {t("rooms.create.vpn")}
                <small>{t("rooms.create.vpnHint")}</small>
              </span>
            </label>

            {vpnActive && (
              <>
                <label htmlFor="limiteDaVpn">
                  {t("rooms.create.vpnCapacity")}
                </label>
                <select
                  id="limiteDaVpn"
                  className="modal-select"
                  data-testid="limite-da-vpn"
                  value={vpnCapacity}
                  onChange={(event) =>
                    setVpnCapacity(Number(event.target.value))
                  }
                >
                  {[2, 3, 4, 5, 6, 7, 8].map((numero) => (
                    <option key={numero} value={numero}>
                      {numero}
                    </option>
                  ))}
                </select>
                <p className="modal-hint">{t("rooms.create.vpnLimitHint")}</p>
              </>
            )}
          </>
        )}

        <label htmlFor="codigoDaSala">{t("rooms.create.code")}</label>
        <input
          id="codigoDaSala"
          maxLength={8}
          autoComplete="off"
          placeholder={t("rooms.create.codePlaceholder")}
          value={code}
          data-testid="codigo-da-nova-sala"
          onChange={(event) => setCode(event.target.value)}
        />
        <p className="modal-hint">{t("rooms.create.codeHint")}</p>

        <label
          className={`panel-check${
            type === "texto" || alwaysTemporary ? " is-locked" : ""
          }`}
        >
          <input
            type="checkbox"
            checked={effectiveTemporary}
            disabled={type === "texto" || alwaysTemporary}
            data-testid="sala-temporaria"
            onChange={(event) => setTemporary(event.target.checked)}
          />
          <span>
            {t("rooms.create.temporary")}
            <small>
              {type === "texto"
                ? mode === "local"
                  ? t("rooms.create.temporaryTextLocal")
                  : t("rooms.create.temporaryText")
                : alwaysTemporary
                  ? t("rooms.create.temporaryNoAccount")
                  : t("rooms.create.temporaryDefault")}
            </small>
          </span>
        </label>

        <label className="panel-check">
          <input
            type="checkbox"
            checked={withPassword}
            data-testid="sala-com-senha"
            onChange={(event) => setWithPassword(event.target.checked)}
          />
          <span>
            {t("rooms.create.requirePassword")}
            <small>{t("rooms.create.passwordHint")}</small>
          </span>
        </label>

        {withPassword && (
          <>
            <label htmlFor="senhaDaSala">{t("rooms.create.password")}</label>
            <input
              id="senhaDaSala"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              placeholder={t("rooms.create.passwordPlaceholder", {
                min: MIN_PASSWORD_LENGTH,
              })}
              value={password}
              data-testid="senha-da-nova-sala"
              onChange={(event) => setPassword(event.target.value)}
            />
          </>
        )}

        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={withPassword && password.length < MIN_PASSWORD_LENGTH}
            data-testid="confirmar-nova-sala"
          >
            {t("rooms.create.create")}
          </button>
        </div>
        {tooShort && (
          <p className="modal-hint" role="alert" data-testid="senha-curta">
            {t("rooms.create.passwordShort", { min: MIN_PASSWORD_LENGTH })}
          </p>
        )}
      </form>
    </Modal>
  );
}
