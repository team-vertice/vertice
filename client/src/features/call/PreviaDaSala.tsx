import "./PreviaDaSala.css";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { EtiquetaDeCargo } from "@/features/cargos/EtiquetaDeCargo";
import { iniciais } from "@/lib/formato";
import { useChamada } from "@/stores/chamada";
import type { ParticipanteDaLista, SalaResumo } from "@/types/signaling";

const cores = ["avatar-lime", "avatar-coral", "avatar-yellow"];

/**
 * Microphone, Headset, or Stream: Same state as the sidebar shows.
 */
function Estado({ pessoa }: { pessoa: ParticipanteDaLista }) {
  if (pessoa.deafened) return <Icone nome="fone" tamanho={16} />;
  if (pessoa.screenSharing) return <Icone nome="tela" tamanho={16} />;
  return <Icone nome="microfone" tamanho={16} />;
}

/**
 * The voice room whose chat is open in the drawer, designed for reading only.
 *
 * It's "reading without entering" brought to the screen: it shows who is in the room (even if
 * no one), the microphone status and which call you continue from — no video,
 * volume, "drawing attention" or any other gesture that only makes sense for
 * who is inside. Enter is the button on the drawer itself.
 */
export function PreviaDaSala({ sala }: { sala: SalaResumo }) {
  const { t } = useTranslation();
  const minha = useChamada((estado) => estado.sala);
  const pessoas = sala.participantes ?? [];

  return (
    <section
      className="voice-stage previa"
      aria-labelledby="previaTitulo"
      data-testid="previa-da-sala"
    >
      <div className="section-heading">
        <div>
          <span className="eyebrow">
            {t("call.preview.readingWithoutJoining")}
          </span>
          <h3 id="previaTitulo">
            <span data-testid="previa-contagem">{sala.count}</span>{" "}
            {sala.count === 1
              ? t("call.preview.onePerson")
              : t("call.preview.manyPeople")}
          </h3>
        </div>
        <span className="live-pill">
          <i /> {t("call.preview.live")}
        </span>
      </div>

      <p className="previa-aviso" data-testid="previa-aviso">
        {minha
          ? t("call.preview.continuesInVoice", {
              sala: minha.name,
              salaLida: sala.name,
            })
          : t("call.preview.reading", { sala: sala.name })}
      </p>

      {pessoas.length > 0 ? (
        <div className="participant-grid">
          {pessoas.map((pessoa, indice) => (
            <article
              className="participant"
              key={pessoa.id}
              data-testid={`previa-${pessoa.id}`}
            >
              <div className={`avatar ${cores[indice % cores.length]}`}>
                {iniciais(pessoa.name)}
              </div>
              <strong className="participant-name">{pessoa.name}</strong>
              {pessoa.bot && (
                <small className="bot-tag" title={t("call.stage.bot")}>
                  BOT
                </small>
              )}
              <span className="participant-state">
                <EtiquetaDeCargo cargo={pessoa.cargo ?? null} pequena />
                {(pessoa.deafened || pessoa.muted || pessoa.screenSharing) && (
                  <span
                    className={`control-icon ${
                      pessoa.deafened || pessoa.muted ? "is-off" : "is-on"
                    }`}
                    title={
                      pessoa.deafened
                        ? t("call.preview.deafened")
                        : pessoa.muted
                          ? t("call.preview.muted")
                          : t("call.preview.sharing")
                    }
                  >
                    <Estado pessoa={pessoa} />
                  </span>
                )}
              </span>
            </article>
          ))}
        </div>
      ) : (
        <p className="previa-vazia" data-testid="previa-vazia">
          {t("call.preview.empty")}
        </p>
      )}
    </section>
  );
}
