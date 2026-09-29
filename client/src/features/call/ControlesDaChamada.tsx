import {
  abrirSeletorDeTela,
  alternarMicrofone,
  alternarSurdez,
  iniciarTransmissao,
  pararTransmissao,
  sairDaSala,
} from "@/lib/runtime";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useTransmissao } from "@/stores/transmissao";

interface Props {
  ajustesAbertos: boolean;
  aoAlternarAjustes: (ancora: DOMRect) => void;
}

const situacoes = {
  conectando: "Conectando...",
  conectado: "Pronto para conversar",
  reconectando: "Reconectando...",
  "sem-conexao": "Sem conexão com o servidor",
} as const;

export function ControlesDaChamada({ ajustesAbertos, aoAlternarAjustes }: Props) {
  const { mudo, surdo } = useAudio();
  const { situacao, sala } = useChamada();
  const compartilhando = useTransmissao((estado) => estado.compartilhando);

  const alternarTela = async () => {
    if (compartilhando) return pararTransmissao();
    // No navegador o seletor é o do próprio Chrome; no desktop abrimos o nosso.
    if (await abrirSeletorDeTela()) await iniciarTransmissao();
  };

  return (
    <footer className="call-controls">
      <div className="voice-status">
        <span className="signal-bars">
          <i />
          <i />
          <i />
          <i />
        </span>
        <div>
          <strong data-testid="situacao">{situacoes[situacao]}</strong>
          <span data-testid="detalhe-da-situacao">
            {surdo
              ? "tudo silenciado"
              : mudo
                ? "microfone desligado"
                : "microfone aberto"}
          </span>
        </div>
      </div>

      <div className="control-actions">
        <div className="control-group">
          <button
            className={`control-button round ${mudo ? "is-off" : ""}`}
            title={mudo ? "Ligar microfone" : "Desligar microfone"}
            aria-label={mudo ? "Ligar microfone" : "Desligar microfone"}
            aria-pressed={mudo}
            data-testid="botao-microfone"
            onClick={() => void alternarMicrofone()}
          >
            <span className="control-icon">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path className="glyph" d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z" />
                <path className="glyph" d="M5 11a7 7 0 0 0 14 0" />
                <path className="glyph" d="M12 18v3" />
                {mudo && <path className="slash" d="M4 4l16 16" />}
              </svg>
            </span>
          </button>
          <button
            className={`control-button round ${surdo ? "is-off" : ""}`}
            title={surdo ? "Voltar a ouvir" : "Silenciar tudo"}
            aria-label={surdo ? "Voltar a ouvir" : "Silenciar tudo"}
            aria-pressed={surdo}
            data-testid="botao-surdez"
            onClick={() => void alternarSurdez()}
          >
            <span className="control-icon">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path className="glyph" d="M4 14v-2a8 8 0 0 1 16 0v2" />
                <path className="glyph" d="M4 14h3v6H5a1 1 0 0 1-1-1v-5Z" />
                <path className="glyph" d="M20 14h-3v6h2a1 1 0 0 0 1-1v-5Z" />
                {surdo && <path className="slash" d="M4 4l16 16" />}
              </svg>
            </span>
          </button>
          <button
            className="control-button round subtle"
            title="Ajustes de áudio"
            aria-label="Ajustes de áudio"
            aria-expanded={ajustesAbertos}
            data-testid="botao-ajustes-de-audio"
            onClick={(evento) =>
              aoAlternarAjustes(evento.currentTarget.getBoundingClientRect())
            }
          >
            <span className="control-icon">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle className="glyph" cx="12" cy="12" r="3.2" />
                <path
                  className="glyph"
                  d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.9 1.9M16.7 16.7l1.9 1.9M18.6 5.4l-1.9 1.9M7.3 16.7l-1.9 1.9"
                />
              </svg>
            </span>
          </button>
        </div>

        <button
          className={`control-button round screen-button ${compartilhando ? "active" : ""}`}
          title={compartilhando ? "Parar de compartilhar" : "Compartilhar tela e áudio do sistema"}
          aria-label={compartilhando ? "Parar de compartilhar" : "Compartilhar tela e áudio do sistema"}
          aria-pressed={compartilhando}
          disabled={!sala}
          data-testid="botao-tela"
          onClick={() => void alternarTela()}
        >
          <span className="control-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect className="glyph" x="3" y="4" width="18" height="12.5" rx="2" />
              <path className="glyph" d="M8.5 20.5h7M12 16.5v4" />
              {compartilhando ? (
                <path className="glyph" d="M9.5 8.5h5v5h-5z" />
              ) : (
                <path className="glyph" d="M12 12.5V7.8m0 0-2 2m2-2 2 2" />
              )}
            </svg>
          </span>
        </button>

        <button
          className="control-button round danger"
          title="Sair da sala"
          aria-label="Sair da sala"
          disabled={!sala}
          data-testid="botao-sair"
          onClick={sairDaSala}
        >
          <span className="control-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                className="glyph"
                d="M4.2 13.4c4.3-4.2 11.3-4.2 15.6 0l-1.7 2.6-3.2-1.1v-2.3a11 11 0 0 0-5.8 0v2.3l-3.2 1.1-1.7-2.6Z"
              />
            </svg>
          </span>
        </button>
      </div>
    </footer>
  );
}
