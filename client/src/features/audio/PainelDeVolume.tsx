import "@/components/Painel.css";
import { usePainelFlutuante } from "@/hooks/usePainelFlutuante";
import { ajustarVolumeDoParticipante, temSomDaTransmissao } from "@/lib/runtime";
import { useAudio } from "@/stores/audio";

export interface AlvoDoVolume {
  peerId: string;
  nome: string;
  ancora: DOMRect;
}

interface Props {
  alvo: AlvoDoVolume | null;
  aoFechar: () => void;
}

export function PainelDeVolume({ alvo, aoFechar }: Props) {
  const volumesDe = useAudio((estado) => estado.volumesDe);
  const { painel, estilo } = usePainelFlutuante<HTMLElement>(
    alvo?.ancora ?? null,
    aoFechar,
  );
  // Assinar o mapa mantém o painel em dia quando o valor muda.
  useAudio((estado) => estado.volumes);

  if (!alvo) return null;
  const ajustes = volumesDe(alvo.nome);
  const mudar = (mudanca: Parameters<typeof ajustarVolumeDoParticipante>[2]) =>
    ajustarVolumeDoParticipante(alvo.peerId, alvo.nome, mudanca);

  return (
    <section
      className="floating-panel volume-panel"
      role="dialog"
      aria-label={`Volume de ${alvo.nome}`}
      ref={painel}
      style={estilo}
      data-testid="painel-de-volume"
      onPointerLeave={aoFechar}
    >
      <h3>{alvo.nome}</h3>
      <p className="panel-note">volume só para você</p>
      <label className="panel-slider">
        <span>
          Voz <b>{Math.round(ajustes.voz * 100)}%</b>
        </span>
        <input
          type="range"
          min={0}
          max={200}
          step={5}
          value={Math.round(ajustes.voz * 100)}
          data-testid="volume-voz"
          onChange={(evento) => mudar({ voz: Number(evento.target.value) / 100 })}
        />
      </label>
      {temSomDaTransmissao(alvo.peerId) && (
        <label className="panel-slider">
          <span>
            Transmissão <b>{Math.round(ajustes.transmissao * 100)}%</b>
          </span>
          <input
            type="range"
            min={0}
            max={200}
            step={5}
            value={Math.round(ajustes.transmissao * 100)}
            data-testid="volume-transmissao"
            onChange={(evento) => mudar({ transmissao: Number(evento.target.value) / 100 })}
          />
        </label>
      )}
      <label className="panel-check">
        <input
          type="checkbox"
          checked={ajustes.silenciado}
          data-testid="silenciar-participante"
          onChange={(evento) => mudar({ silenciado: evento.target.checked })}
        />
        <span>Silenciar esta pessoa</span>
      </label>
    </section>
  );
}
