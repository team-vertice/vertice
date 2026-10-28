import { useTranslation } from "react-i18next";
import { iniciais } from "@/lib/formato";
import { EU, useQuemFala } from "@/hooks/useQuemFala";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { IconeDoEfeito } from "@/features/efeitos/IconeDoEfeito";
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

function descrever(pessoa: Partial<Participante>): any {
  if (pessoa.conexao === "failed") return <AiOutlineDisconnect size="10px" />;
  if (pessoa.surdo) return <PhoneIcon isMuted={pessoa.surdo} />;
  if (pessoa.compartilhando) return <PiScreencastBold size="10px" />;
  return pessoa.mudo ? <MicIcon isMuted={pessoa.mudo} /> : "";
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
  const tocando = useEfeitos((estado) => estado.tocando);
  const { transmissoes, modo, definirModo } = useTransmissao();
  const compartilhando = useTransmissao((estado) => estado.compartilhando);
  const mudo = useAudio((estado) => estado.mudo);
  const surdo = useAudio((estado) => estado.surdo);
  const falando = useQuemFala();
  const volumesDe = useAudio((estado) => estado.volumesDe);
  useAudio((estado) => estado.volumes); // monitors local adjustments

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
          className={`participant ${falando.has(EU) ? "is-speaking" : ""}`}
          data-testid="participante-local"
          data-local=""
          data-falando={falando.has(EU) || undefined}
        >
          <EfeitoNoCard efeito={meuId ? tocando[meuId] : undefined} />
          <div className="avatar avatar-coral">{iniciais(meuNome)}</div>
          {falando.has(EU) && (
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
              className={`control-icon ${mudo || surdo ? "is-off" : "is-on"}`}
            >
              {descrever({ mudo, compartilhando, surdo })}
            </span>
          </span>
        </article>

        {participantes.map((pessoa, indice) => {
          const ajustes = volumesDe(pessoa.nome);
          const porcentagem = Math.round(ajustes.voz * 100);
          const detalhe = ajustes.silenciado
            ? t("call.stage.mutedByYou")
            : porcentagem !== 100
              ? t("call.stage.volumeAt", { percent: porcentagem })
              : "";
          return (
            <article
              key={pessoa.id}
              className={`participant ${ajustes.silenciado ? "is-silenced" : ""} ${
                falando.has(pessoa.id) ? "is-speaking" : ""
              } ${pessoa.botoes?.length ? "tem-botoes" : ""}`}
              data-testid={`participante-${pessoa.id}`}
              data-participante={pessoa.id}
              data-falando={falando.has(pessoa.id) || undefined}
            >
              <EfeitoNoCard efeito={tocando[pessoa.id]} />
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
                title={t("call.stage.volumeOf", { nome: pessoa.nome })}
                aria-label={t("call.stage.volumeOf", { nome: pessoa.nome })}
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
              <button
                type="button"
                className="participant-shake"
                title={t("call.stage.callAttention", { nome: pessoa.nome })}
                aria-label={t("call.stage.callAttention", {
                  nome: pessoa.nome,
                })}
                data-testid={`chamar-atencao-${pessoa.id}`}
                onClick={() => chamarAtencao(pessoa.id)}
              >
                <PiVibrate size="14px" />
              </button>
              <strong className="participant-name">
                {pessoa.nome}{" "}
                {pessoa.bot && (
                  <small className="bot-tag" title={t("call.stage.bot")}>
                    BOT
                  </small>
                )}{" "}
              </strong>

              {pessoa.bot && pessoa.botoes?.length ? (
                <BotoesDoBot
                  botId={pessoa.id.replace(/^bot:/, "")}
                  nome={pessoa.nome}
                  botoes={pessoa.botoes}
                />
              ) : null}

              <span className="participant-state">
                {detalhe && ` · ${detalhe}`}

                <span
                  className={`control-icon ${pessoa.surdo || pessoa.mudo ? "is-off" : "is-on"}`}
                >
                  {descrever(pessoa)}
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
