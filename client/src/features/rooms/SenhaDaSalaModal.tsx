import { useEffect, useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { abrirSalaDeTexto } from "@/lib/chat/cliente";
import { entrarNaSala } from "@/lib/runtime";
import { useChamada } from "@/stores/chamada";

export function SenhaDaSalaModal() {
  const pedido = useChamada((estado) => estado.salaPedindoSenha);
  const fechar = useChamada((estado) => estado.fecharPedidoDeSenha);
  const salas = useChamada((estado) => estado.salas);
  const [senha, setSenha] = useState("");

  // Cada pedido começa com o campo limpo, inclusive depois de errar.
  useEffect(() => setSenha(""), [pedido?.codigo, pedido?.tentativaErrada]);

  if (!pedido) return null;

  const nome =
    salas.find((sala) => sala.code === pedido.codigo)?.name ?? pedido.codigo;

  const entrar = (evento: FormEvent) => {
    evento.preventDefault();
    if (!senha) return;
    // Sala de texto é canal: abre para ler e escrever, sem entrar na chamada.
    if (pedido.texto) abrirSalaDeTexto(pedido.codigo, senha);
    else entrarNaSala(pedido.codigo, senha);
  };

  return (
    <Modal
      titulo={`Senha de ${nome}`}
      eyebrow="sala protegida"
      descricao="A senha vale enquanto o servidor estiver no ar; ela não fica guardada no seu computador."
      aberto
      aoFechar={fechar}
      testId="modal-senha-da-sala"
    >
      <form onSubmit={entrar}>
        <label htmlFor="senhaParaEntrar">Esta sala pede senha</label>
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
            Senha incorreta. Tente de novo.
          </p>
        )}
        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={fechar}>
            Cancelar
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={!senha}
            data-testid="confirmar-senha-da-sala"
          >
            {pedido.texto ? "Abrir" : "Entrar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
