import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { openTextRoom } from "@/lib/chat/client";
import { entrarNaSala } from "@/lib/runtime";
import { useCall } from "@/stores/call";

export function SenhaDaSalaModal() {
  const { t } = useTranslation();
  const pedido = useCall((state) => state.salaPedindoSenha);
  const close = useCall((state) => state.fecharPedidoDeSenha);
  const rooms = useCall((state) => state.salas);
  const [password, setSenha] = useState("");

  // Each order starts with a clean field, even after making a mistake.
  useEffect(() => setSenha(""), [pedido?.codigo, pedido?.tentativaErrada]);

  if (!pedido) return null;

  const name =
    rooms.find((room) => room.code === pedido.codigo)?.name ?? pedido.codigo;

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (!password) return;
    // Text room is a channel: open to read and write, without joining the call.
    if (pedido.texto) openTextRoom(pedido.codigo, password);
    else entrarNaSala(pedido.codigo, password);
  };

  return (
    <Modal
      titulo={t("rooms.password.title", { nome: name })}
      eyebrow={t("rooms.password.eyebrow")}
      descricao={t("rooms.password.description")}
      aberto
      aoFechar={close}
      testId="modal-senha-da-sala"
    >
      <form onSubmit={join}>
        <label htmlFor="senhaParaEntrar">{t("rooms.password.label")}</label>
        <input
          id="senhaParaEntrar"
          type="password"
          autoFocus
          autoComplete="off"
          value={password}
          data-testid="senha-para-entrar"
          onChange={(event) => setSenha(event.target.value)}
        />
        {pedido.tentativaErrada && (
          <p className="modal-hint" role="alert" data-testid="senha-incorreta">
            {t("rooms.password.wrong")}
          </p>
        )}
        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={close}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={!password}
            data-testid="confirmar-senha-da-sala"
          >
            {pedido.texto
              ? t("rooms.password.open")
              : t("rooms.password.enter")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
