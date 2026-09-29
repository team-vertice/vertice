import { iniciais } from "@/lib/formato";
import { EU, useQuemFala } from "@/hooks/useQuemFala";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useTransmissao } from "@/stores/transmissao";
import type { ModoDeVisualizacao, Participante } from "@/types/domain";
import { PreviaLocal } from "@/features/screenshare/PreviaLocal";
import { VideoRemoto } from "./VideoRemoto";

interface Props {
  aoAbrirVolume: (peerId: string, nome: string, ancora: DOMRect) => void;
}

const modos: { valor: ModoDeVisualizacao; icone: string; rotulo: string }[] = [
  { valor: "grade", icone: "▦", rotulo: "Grade de participantes" },
  { valor: "destaque", icone: "▤", rotulo: "Destacar a transmissão" },
  { valor: "transmissao", icone: "▣", rotulo: "Só a transmissão" },
];

const cores = ["avatar-lime", "avatar-coral", "avatar-yellow"];

function descrever(pessoa: Participante): string {
  if (pessoa.conexao === "failed") return "sem conexão";
  if (pessoa.surdo) return "sem ouvir ninguém";
  if (pessoa.compartilhando) return "compartilhando tela";
  return pessoa.mudo ? "microfone desligado" : "microfone ativo";
}

export function PalcoDeVoz({ aoAbrirVolume }: Props) {
  const { participantes, nome, sala } = useChamada();
  const { transmissoes, modo, definirModo } = useTransmissao();
  const compartilhando = useTransmissao((estado) => estado.compartilhando);
  const mudo = useAudio((estado) => estado.mudo);
  const falando = useQuemFala();
  const volumesDe = useAudio((estado) => estado.volumesDe);
  useAudio((estado) => estado.volumes); // acompanha os ajustes locais

  if (!sala) return null;

  const total = participantes.length + 1;
  const meuNome = nome || "visitante";

  return (
    <section className="voice-stage" aria-labelledby="voiceStageTitle">
      <div className="section-heading">
        <div>
          <span className="eyebrow">ao vivo agora</span>
          <h3 id="voiceStageTitle">
            <span data-testid="contagem">{total}</span>{" "}
            <span>{total === 1 ? "pessoa na sala" : "pessoas na sala"}</span>
          </h3>
        </div>
        <div className="stage-tools">
          <div className="view-switch" role="group" aria-label="Modo de visualização">
            {modos.map((item) => (
              <button
                key={item.valor}
                type="button"
                className={`view-button ${modo === item.valor ? "active" : ""}`}
                title={item.rotulo}
                aria-label={item.rotulo}
                data-testid={`modo-${item.valor}`}
                onClick={() => definirModo(item.valor)}
              >
                {item.icone}
              </button>
            ))}
          </div>
          <span className="live-pill">
            <i /> ao vivo
          </span>
        </div>
      </div>

      <div className="participant-grid" data-testid="grade-de-participantes">
        <article
          className={`participant ${falando.has(EU) ? "is-speaking" : ""}`}
          data-testid="participante-local"
          data-falando={falando.has(EU) || undefined}
        >
          <div className="avatar avatar-coral">{iniciais(meuNome)}</div>
          {falando.has(EU) && (
            <div className="speaking-wave">
              <i />
              <i />
              <i />
            </div>
          )}
          <strong className="participant-name">{meuNome} (você)</strong>
          <span className="participant-state">
            {compartilhando ? "compartilhando tela" : mudo ? "microfone desligado" : "microfone ativo"}
          </span>
        </article>

        {participantes.map((pessoa, indice) => {
          const ajustes = volumesDe(pessoa.nome);
          const porcentagem = Math.round(ajustes.voz * 100);
          const detalhe = ajustes.silenciado
            ? "silenciado por você"
            : porcentagem !== 100
              ? `voz em ${porcentagem}%`
              : "";
          return (
            <article
              key={pessoa.id}
              className={`participant ${ajustes.silenciado ? "is-silenced" : ""} ${
                falando.has(pessoa.id) ? "is-speaking" : ""
              }`}
              data-testid={`participante-${pessoa.id}`}
              data-falando={falando.has(pessoa.id) || undefined}
            >
              <div className={`avatar ${cores[indice % cores.length]}`}>
                {iniciais(pessoa.nome)}
              </div>
              {falando.has(pessoa.id) && (
                <div className="speaking-wave">
                  <i />
                  <i />
                  <i />
                </div>
              )}
              <button
                type="button"
                className="participant-volume"
                title={`Volume de ${pessoa.nome}`}
                aria-label={`Volume de ${pessoa.nome}`}
                data-testid={`abrir-volume-${pessoa.id}`}
                onClick={(evento) =>
                  aoAbrirVolume(
                    pessoa.id,
                    pessoa.nome,
                    evento.currentTarget.getBoundingClientRect(),
                  )
                }
              >
                {ajustes.silenciado ? "⊘" : "◍"}
              </button>
              <strong className="participant-name">{pessoa.nome}</strong>
              <span className="participant-state">
                {descrever(pessoa)}
                {detalhe && ` · ${detalhe}`}
              </span>
            </article>
          );
        })}
      </div>

      <div className="remote-media-grid" aria-live="polite" data-testid="grade-de-transmissoes">
        <PreviaLocal />
        {transmissoes.map((peerId) => (
          <VideoRemoto
            key={peerId}
            peerId={peerId}
            nome={participantes.find((p) => p.id === peerId)?.nome ?? "participante"}
            aoAbrirVolume={aoAbrirVolume}
          />
        ))}
      </div>
    </section>
  );
}
