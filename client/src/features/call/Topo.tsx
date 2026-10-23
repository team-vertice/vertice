import { useChamada } from "@/stores/chamada";

interface Props {
  aoAvisar: (mensagem: string) => void;
}

export function Topo({ aoAvisar }: Props) {
  const sala = useChamada((estado) => estado.sala);
  const salaDeTexto = useChamada((estado) => estado.salaDeTexto);
  const texto = Boolean(salaDeTexto);

  const copiar = async (texto: string, confirmacao: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      aoAvisar(confirmacao);
    } catch {
      aoAvisar("Não consegui copiar; o navegador bloqueou a área de transferência.");
    }
  };

  return (
    <header className="topbar">
      <div className="room-heading">
        <div className="room-symbol" aria-hidden="true">
          {texto ? "✎" : "⌁"}
        </div>
        <div>
          <h1 data-testid="titulo-da-sala">
            {salaDeTexto?.name ?? sala?.name ?? "Nenhuma sala"}
          </h1>
          <p>
            {texto
              ? sala
                ? `sala de texto · na voz em ${sala.name}`
                : "sala de texto · leitura e escrita"
              : sala
                ? "sala de voz ativa"
                : "escolha uma sala na barra lateral"}
          </p>
        </div>
      </div>
      <div className="topbar-actions">
        {!texto && (
          <span className="secure-label">
            <i className="secure-dot" /> WebRTC protegido
          </span>
        )}
        {!texto && (
          <>
            <button
              className="code-button"
              title="Copiar código da sala"
              disabled={!sala}
              data-testid="codigo-da-sala"
              onClick={() => sala && void copiar(sala.code, "Código copiado.")}
            >
              código <strong>{sala?.code ?? "---"}</strong>
            </button>
            <button
              className="icon-button"
              title="Copiar convite"
              aria-label="Copiar convite"
              disabled={!sala}
              onClick={() =>
                sala &&
                void copiar(
                  `${location.origin}/?sala=${sala.code}`,
                  "Convite copiado.",
                )
              }
            >
              ↗
            </button>
          </>
        )}
      </div>
    </header>
  );
}
