import { obterPonte } from "@/lib/desktop/ponte";
import { useChamada } from "@/stores/chamada";

/**
 * Fim de linha: o endereço configurado não é um servidor Vértice compatível.
 * Tentar de novo não resolveria, então o que a tela oferece é o caminho de
 * saída — trocar o endereço, ou voltar para o servidor desta máquina.
 */
export function AvisoDeIncompatibilidade() {
  const motivo = useChamada((estado) => estado.incompatibilidade);
  const ponte = obterPonte();
  if (!motivo) return null;

  return (
    <div className="modal-backdrop" data-testid="aviso-de-incompatibilidade">
      <section className="modal" role="alertdialog" aria-label="Servidor incompatível">
        <span className="eyebrow">servidor</span>
        <h2>Não dá para conversar com esse servidor.</h2>
        <p className="modal-hint" data-testid="motivo-da-incompatibilidade">
          {motivo}
        </p>
        {ponte ? (
          <div className="auth-actions">
            <button
              type="button"
              className="secondary-button"
              data-testid="voltar-para-esta-maquina"
              onClick={() => void ponte.definirServidor(null)}
            >
              Usar o servidor desta máquina
            </button>
            <button
              type="button"
              className="primary-button"
              data-testid="recarregar-app"
              onClick={() => location.reload()}
            >
              Tentar de novo
            </button>
          </div>
        ) : (
          <p className="modal-hint">
            Abra o endereço de um servidor Vértice no navegador.
          </p>
        )}
      </section>
    </div>
  );
}
