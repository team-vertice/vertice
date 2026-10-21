import { useAudio } from "@/stores/audio";

/** Aba Configuração do modal de entrada: ligar/desligar as notificações e o som delas. */
export function ConfiguracaoDeNotificacoes() {
  const notificacoes = useAudio((estado) => estado.notificacoes);
  const somDasNotificacoes = useAudio((estado) => estado.somDasNotificacoes);
  const { definirNotificacoes, definirSomDasNotificacoes } = useAudio.getState();

  return (
    <div className="hotkeys" data-testid="configuracao-de-notificacoes">
      <h3 className="config-titulo">Notificações</h3>
      <label className="hotkey-row option-row">
        <span className="hotkey-label">
          Mensagens e menções <small>avisa quando alguém da chamada escreve ou chama você (@)</small>
        </span>
        <input
          type="checkbox"
          checked={notificacoes}
          data-testid="notificacoes"
          onChange={(evento) => definirNotificacoes(evento.target.checked)}
        />
      </label>
      <label className={`hotkey-row option-row${notificacoes ? "" : " is-disabled"}`}>
        <span className="hotkey-label">
          Som <small>toca um som junto com o aviso</small>
        </span>
        <input
          type="checkbox"
          checked={somDasNotificacoes}
          disabled={!notificacoes}
          data-testid="som-das-notificacoes"
          onChange={(evento) => definirSomDasNotificacoes(evento.target.checked)}
        />
      </label>
      <p className="modal-hint">Só nesta máquina; ninguém mais é afetado.</p>
    </div>
  );
}
