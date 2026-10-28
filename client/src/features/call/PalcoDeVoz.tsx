import { useTranslation } from "react-i18next";
import { iniciais } from "@/lib/formato";
import { EU, useQuemFala } from "@/hooks/useQuemFala";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { IconeDoEfeito } from "@/features/effects/IconeDoEfeito";
import {
  useEfeitos,
  type EfeitoNoCard as EfeitoNoCardTipo,
} from "@/stores/efeitos";
import { useTransmissao } from "@/stores/transmissao";
import type { ModoDeVisualizacao, Participante } from "@/types/domain";
import { PreviaLocal } from "@/features/screenshare/PreviaLocal";
import { VideoRemoto } from "./VideoRemoto";
import { BotoesDoBot } from "./BotoesDoBot";
import { MicIcon } from "@/components/Icons/mic";
import { PiScreencastBold } from "react-icons/pi";
import { PhoneIcon } from "@/components/Icons/phone";
import { AiOutlineDisconnect } from "react-icons/ai";
import { PiVibrate } from "react-icons/pi";
import { chamarAtencao } from "@/lib/runtime";

interface Props {
  aoAbrirVolume: (peerId: string, nome: string, ancora: DOMRect) => void;
}

const modos: {
  valor: ModoDeVisualizacao;
  icone: string;
  rotuloKey: "call.stage.grid" | "call.stage.highlight" | "call.stage.broadcastOnly";
}[] = [
  { valor: "grade", icone: "▦", rotuloKey: "call.stage.grid" },
  { valor: "destaque", icone: "▤", rotuloKey: "call.stage.highlight" },
  { valor: "transmissao", icone: "▣", rotuloKey: "call.stage.broadcastOnly" },
];

const cores = ["avatar-lime", "avatar-coral", "avatar-yellow"];

function descrever(person: Partial<Participante>): any {
  if (person.conexao === "failed") return <AiOutlineDisconnect size="10px" />;
  if (person.surdo) return <PhoneIcon isMuted={person.surdo} />;
  if (person.compartilhando) return <PiScreencastBold size="10px" />;
  return person.mudo ? <MicIcon isMuted={person.mudo} /> : "";
}

/**
 * The effect that the person just touched, on top of their card.
 */
function EfeitoNoCard({ efeito }: { efeito?: EfeitoNoCardTipo }) {
  if (!efeito) return null;
  return (
    <span
      key={efeito.toque}
      className="participant-efeito"
      title={efeito.texto}
      data-testid="efeito-no-card"
    >
      <IconeDoEfeito icone={efeito.icone} />
    </span>
  );
}

export function PalcoDeVoz({ aoAbrirVolume }: Props) {
  const { t } = useTranslation();
  const { participantes, nome, sala, meuId } = useChamada();
  const tocando = useEfeitos((state) => state.tocando);
  const { transmissoes, modo, definirModo } = useTransmissao();
  const sharing = useTransmissao((state) => state.compartilhando);
  const muted = useAudio((state) => state.mudo);
  const deafened = useAudio((state) => state.surdo);
  const speaking = useQuemFala();
  const volumesDe = useAudio((state) => state.volumesDe);
  useAudio((state) => state.volumes); // monitors local adjustments

  if (!sala) return null;

  const total = participantes.length + 1;
  const meuNome = nome || t("call.stage.guest");

  return (
    <section className="voice-stage" aria-labelledby="voiceStageTitle">
      <div className="section-heading">
        <div>
          <span className="eyebrow">{t("call.stage.liveNow")}</span>
          <h3 id="voiceStageTitle">
            <span data-testid="contagem">{total}</span>{" "}
            <span>
              {total === 1
                ? t("call.stage.onePerson")
                : t("call.stage.manyPeople")}
            </span>
          </h3>
        </div>
        <div className="stage-tools">
          <div
            className="view-switch"
            role="group"
            aria-label={t("call.stage.viewMode")}
          >
            {modos.map((item) => (
              <button
                key={item.valor}
                type="button"
                className={`view-button ${modo === item.valor ? "active" : ""}`}
                title={t(item.rotuloKey)}
                aria-label={t(item.rotuloKey)}
                data-testid={`modo-${item.valor}`}
                onClick={() => definirModo(item.valor)}
              >
                {item.icone}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="shake-all"
            title={t("call.stage.callEveryone")}
            aria-label={t("call.stage.callEveryone")}
            data-testid="chamar-atencao-todos"
            disabled={participantes.length === 0}
            onClick={() => chamarAtencao()}
          >
            <PiVibrate size="16px" /> {t("call.stage.callEveryoneShort")}
          </button>
          <span className="live-pill">
            <i /> {t("call.stage.live")}
          </span>
        </div>
      </div>

      <div className="participant-grid" data-testid="grade-de-participantes">
        <article
          className={`participant ${speaking.has(EU) ? "is-speaking" : ""}`}
          data-testid="participante-local"
          data-local=""
          data-falando={speaking.has(EU) || undefined}
        >
          <EfeitoNoCard efeito={meuId ? tocando[meuId] : undefined} />
          <div className="avatar avatar-coral">{iniciais(meuNome)}</div>
          {speaking.has(EU) && (
            <div className="speaking-wave">
              <i />
              <i />
              <i />
            </div>
          )}
          <strong className="participant-name">
            {t("call.stage.you", { nome: meuNome })}
          </strong>
          <span className="participant-state">
            <span
              className={`control-icon ${muted || deafened ? "is-off" : "is-on"}`}
            >
              {descrever({ mudo: muted, compartilhando: sharing, surdo: deafened })}
            </span>
          </span>
        </article>

        {participantes.map((person, indice) => {
          const settings = volumesDe(person.nome);
          const porcentagem = Math.round(settings.voz * 100);
          const detalhe = settings.silenciado
            ? t("call.stage.mutedByYou")
            : porcentagem !== 100
              ? t("call.stage.volumeAt", { percent: porcentagem })
              : "";
          return (
            <article
              key={person.id}
              className={`participant ${settings.silenciado ? "is-silenced" : ""} ${
                speaking.has(person.id) ? "is-speaking" : ""
              } ${person.botoes?.length ? "tem-botoes" : ""}`}
              data-testid={`participante-${person.id}`}
              data-participante={person.id}
              data-falando={speaking.has(person.id) || undefined}
            >
              <EfeitoNoCard efeito={tocando[person.id]} />
              <div className={`avatar ${cores[indice % cores.length]}`}>
                {iniciais(person.nome)}
              </div>
              {speaking.has(person.id) && (
                <div className="speaking-wave">
                  <i />
                  <i />
                  <i />
                </div>
              )}
              <button
                type="button"
                className="participant-volume"
                title={t("call.stage.volumeOf", { nome: person.nome })}
                aria-label={t("call.stage.volumeOf", { nome: person.nome })}
                data-testid={`abrir-volume-${person.id}`}
                onClick={(event) =>
                  aoAbrirVolume(
                    person.id,
                    person.nome,
                    event.currentTarget.getBoundingClientRect(),
                  )
                }
              >
                {settings.silenciado ? "⊘" : "◍"}
              </button>
              <button
                type="button"
                className="participant-shake"
                title={t("call.stage.callAttention", { nome: person.nome })}
                aria-label={t("call.stage.callAttention", {
                  nome: person.nome,
                })}
                data-testid={`chamar-atencao-${person.id}`}
                onClick={() => chamarAtencao(person.id)}
              >
                <PiVibrate size="14px" />
              </button>
              <strong className="participant-name">
                {person.nome}{" "}
                {person.bot && (
                  <small className="bot-tag" title={t("call.stage.bot")}>
                    BOT
                  </small>
                )}{" "}
              </strong>

              {person.bot && person.botoes?.length ? (
                <BotoesDoBot
                  botId={person.id.replace(/^bot:/, "")}
                  nome={person.nome}
                  botoes={person.botoes}
                />
              ) : null}

              <span className="participant-state">
                {detalhe && ` · ${detalhe}`}

                <span
                  className={`control-icon ${person.surdo || person.mudo ? "is-off" : "is-on"}`}
                >
                  {descrever(person)}
                </span>
              </span>
            </article>
          );
        })}
      </div>

      <div
        className="remote-media-grid"
        aria-live="polite"
        data-testid="grade-de-transmissoes"
      >
        <PreviaLocal />
        {transmissoes.map((peerId) => (
          <VideoRemoto
            key={peerId}
            peerId={peerId}
            nome={
              participantes.find((p) => p.id === peerId)?.nome ??
              t("call.stage.participant")
            }
            aoAbrirVolume={aoAbrirVolume}
          />
        ))}
      </div>
    </section>
  );
}
