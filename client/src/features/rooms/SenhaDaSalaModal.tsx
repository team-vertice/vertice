import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { abrirSalaDeTexto } from "@/lib/chat/cliente";
import { entrarNaSala } from "@/lib/runtime";
import { useChamada } from "@/stores/chamada";

export function SenhaDaSalaModal() {
  const { t } = useTranslation();
  const pedido = useChamada((estado) => estado.salaPedindoSenha);
  const fechar = useChamada((estado) => estado.fecharPedidoDeSenha);
  const salas = useChamada((estado) => estado.salas);
  const [senha, setSenha] = useState("");

  // Each order starts with a clean field, even after making a mistake.
  useEffect(() => setSenha(""), [pedido?.codigo, pedido?.tentativaErrada]);

  if (!pedido) return null;

  const nome =
    salas.find((sala) => sala.code === pedido.codigo)?.name ?? pedido.codigo;

  const entrar = (evento: FormEvent) => {
    evento.preventDefault();
    if (!senha) return;
    // Text room is a channel: open to read and write, without joining the call.
    if (pedido.texto) abrirSalaDeTexto(pedido.codigo, senha);
    else entrarNaSala(pedido.codigo, senha);
  };

  return (
    <Modal
      titulo={t("rooms.password.title", { nome })}
      eyebrow={t("rooms.password.eyebrow")}
      descricao={t("rooms.password.description")}
      aberto
      aoFechar={fechar}
      testId="modal-senha-da-sala"
    >
      <form onSubmit={entrar}>
        <label htmlFor="senhaParaEntrar">{t("rooms.password.label")}</label>
        <input
          id="senhaParaEntrar"
          type="password"
          autoFocus
          autoComplete="off"
          value={senha}
          data-testid="senha-para-entrar"
          onChange={(evento) => setSenha(evento.target.value)}
        />
        {pedido.tentativaErrada && (
          <p className="modal-hint" role="alert" data-testid="senha-incorreta">
            {t("rooms.password.wrong")}
          </p>
        )}
        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={fechar}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={!senha}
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
