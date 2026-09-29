import { useChamada } from "@/stores/chamada";

interface Props {
  aoAvisar: (mensagem: string) => void;
}

export function Topo({ aoAvisar }: Props) {
  const sala = useChamada((estado) => estado.sala);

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
          ⌁
        </div>
        <div>
          <h1 data-testid="titulo-da-sala">{sala?.name ?? "Nenhuma sala"}</h1>
          <p>{sala ? "sala de voz ativa" : "escolha uma sala na barra lateral"}</p>
        </div>
      </div>
      <div className="topbar-actions">
        <span className="secure-label">
          <i className="secure-dot" /> WebRTC protegido
        </span>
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
      </div>
    </header>
  );
}
