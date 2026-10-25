import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";

interface Props {
  aoAvisar: (mensagem: string) => void;
}

export function Topo({ aoAvisar }: Props) {
  const sala = useChamada((estado) => estado.sala);
  const salaDeTexto = useChamada((estado) => estado.salaDeTexto);
  const salas = useChamada((estado) => estado.salas);
  const lendoDeFora = useChat((estado) => estado.deFora);
  const codigoLido = useChat((estado) => estado.sala);
  // Sala de voz cujo chat está aberto na gaveta, sem entrar nela.
  const espiada =
    !salaDeTexto && lendoDeFora
      ? (salas.find((item) => item.code === codigoLido && item.tipo !== "texto") ?? null)
      : null;
  const texto = Boolean(salaDeTexto);
  // O cabeçalho fala da sala que está na tela — não da chamada, que pode ser
  // outra (aí ela aparece como "na voz em …").
  const mostrada = salaDeTexto ?? espiada ?? sala;
  const convite = !texto && !espiada;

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
          {texto ? "✎" : (espiada?.icon ?? "⌁")}
        </div>
        <div>
          <h1 data-testid="titulo-da-sala">
            {mostrada?.name ?? "Nenhuma sala"}
          </h1>
          <p>
            {texto
              ? sala
                ? `sala de texto · na voz em ${sala.name}`
                : "sala de texto · leitura e escrita"
              : espiada
                ? sala
                  ? `sala de voz · na voz em ${sala.name}`
                  : "sala de voz · lendo sem entrar"
                : sala
                  ? "sala de voz ativa"
                  : "escolha uma sala na barra lateral"}
          </p>
        </div>
      </div>
      <div className="topbar-actions">
        {convite && (
          <span className="secure-label">
            <i className="secure-dot" /> WebRTC protegido
          </span>
        )}
        {convite && (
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
