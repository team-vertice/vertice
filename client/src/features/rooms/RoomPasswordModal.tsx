import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { openTextRoom } from "@/lib/chat/client";
import { joinRoom } from "@/lib/runtime";
import { useCall } from "@/stores/call";

export function RoomPasswordModal() {
  const { t } = useTranslation();
  const request = useCall((state) => state.roomAskingPassword);
  const closePrompt = useCall((state) => state.closePasswordPrompt);
  const rooms = useCall((state) => state.rooms);
  const [password, setPassword] = useState("");

  // Each order starts with a clean field, even after making a mistake.
  useEffect(() => setPassword(""), [request?.code, request?.wrongAttempt]);

  if (!request) return null;

  const name =
    rooms.find((room) => room.code === request.code)?.roomName ?? request.code;

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (!password) return;
    // Text room is a channel: open to read and write, without joining the call.
    if (request.text) openTextRoom(request.code, password);
    else joinRoom(request.code, password);
  };

  return (
    <Modal
      title={t("rooms.password.title", { nome: name })}
      eyebrow={t("rooms.password.eyebrow")}
      description={t("rooms.password.description")}
      open
      onClose={closePrompt}
      testId="room-password-modal"
    >
      <form onSubmit={join}>
        <label htmlFor="joinPassword">{t("rooms.password.label")}</label>
        <input
          id="joinPassword"
          type="password"
          autoFocus
          autoComplete="off"
          value={password}
          data-testid="join-password"
          onChange={(event) => setPassword(event.target.value)}
        />
        {request.wrongAttempt && (
          <p className="modal-hint" role="alert" data-testid="incorrect-password">
            {t("rooms.password.wrong")}
          </p>
        )}
        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={closePrompt}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={!password}
            data-testid="confirm-room-password"
          >
            {request.text
              ? t("rooms.password.open")
              : t("rooms.password.enter")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
