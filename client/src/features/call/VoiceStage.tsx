import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { SELF, useSpeaking } from "@/hooks/useSpeaking";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { IconeDoEfeito } from "@/features/effects/EffectIcon";
import {
  useEffects,
  type EfeitoNoCard as EfeitoNoCardTipo,
} from "@/stores/effects";
import { useStreaming } from "@/stores/streaming";
import { useCamera } from "@/stores/camera";
import type { ViewMode, Participant } from "@/types/domain";
import { PreviaLocal } from "@/features/screenshare/LocalPreview";
import { VideoRemoto } from "./RemoteVideo";
import { BotoesDoBot } from "./BotButtons";
import { AjustesDaCamera } from "./CameraSettings";
import { StatusIcons } from "@/components/Icons/status";
import { UserAvatar } from "@/components/UserAvatar";
import { AiOutlineDisconnect } from "react-icons/ai";
import { PiVibrate } from "react-icons/pi";
import { chamarAtencao } from "@/lib/runtime";

interface Props {
  aoAbrirVolume: (peerId: string, nome: string, ancora: DOMRect) => void;
}

const modos: {
  valor: ViewMode;
  icone: string;
  rotuloKey:
    | "call.stage.grid"
    | "call.stage.highlight"
    | "call.stage.broadcastOnly";
}[] = [
  { valor: "grade", icone: "▦", rotuloKey: "call.stage.grid" },
  { valor: "destaque", icone: "▤", rotuloKey: "call.stage.highlight" },
  { valor: "transmissao", icone: "▣", rotuloKey: "call.stage.broadcastOnly" },
];

function descrever(person: Partial<Participant>) {
  if (person.conexao === "failed")
    return <AiOutlineDisconnect size="12px" />;
  return (
    <StatusIcons
      muted={person.mudo}
      deafened={person.surdo}
      sharing={person.compartilhando}
    />
  );
}

/** Camera video inside the participant card; the name is the only overlay. */
function CameraFeed({
  stream,
  espelhado = false,
}: {
  stream: MediaStream | null;
  espelhado?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (element.srcObject !== stream) element.srcObject = stream;
    void Promise.resolve(element.play()).catch(() => undefined);
  }, [stream]);
  if (!stream) return null;
  return (
    <video
      ref={video}
      className={`participant-camera${espelhado ? " is-local" : ""}`}
      autoPlay
      playsInline
      muted
    />
  );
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
  const { participantes, nome: name, sala: room, meuId, perfil } = useCall();
  const tocando = useEffects((state) => state.tocando);
  const { transmissoes, modo, definirModo } = useStreaming();
  const sharing = useStreaming((state) => state.compartilhando);
  const muted = useAudio((state) => state.mudo);
  const deafened = useAudio((state) => state.surdo);
  const speaking = useSpeaking();
  const volumesDe = useAudio((state) => state.volumesDe);
  useAudio((state) => state.volumes); // monitors local adjustments
  const cameraLigada = useCamera((state) => state.ligada);
  const cameraLocal = useCamera((state) => state.local);
  const camerasRemotas = useCamera((state) => state.remotas);

  if (!room) return null;

  const cameraPropria = cameraLigada && Boolean(cameraLocal);

  const total = participantes.length + 1;
  const meuNome = name || t("call.stage.guest");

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
          className={`participant ${cameraPropria ? "is-camera" : ""} ${
            speaking.has(SELF) ? "is-speaking" : ""
          }`}
          data-testid="participante-local"
          data-local=""
          data-camera={cameraPropria || undefined}
          data-falando={speaking.has(SELF) || undefined}
        >
          {cameraPropria ? (
            <>
              <CameraFeed stream={cameraLocal} espelhado />
              <AjustesDaCamera />
              <div className="participant-camera-footer">
                <strong className="participant-name">{meuNome}</strong>
                <span
                  className="participant-state participant-camera-state"
                  data-testid="estado-camera-local"
                >
                  <span
                    className={`control-icon ${muted || deafened ? "is-off" : "is-on"}`}
                  >
                    {descrever({
                      mudo: muted,
                      compartilhando: sharing,
                      surdo: deafened,
                    })}
                  </span>
                </span>
              </div>
            </>
          ) : (
            <>
              <EfeitoNoCard efeito={meuId ? tocando[meuId] : undefined} />
              <UserAvatar
                name={meuNome}
                avatar={perfil?.avatar}
                avatarMime={perfil?.avatarMime}
                speaking={speaking.has(SELF)}
                colorIndex={0}
              />
              {speaking.has(SELF) && (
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
                  {descrever({
                    mudo: muted,
                    compartilhando: sharing,
                    surdo: deafened,
                  })}
                </span>
              </span>
            </>
          )}
        </article>

        {participantes.map((person, indice) => {
          const settings = volumesDe(person.nome);
          const porcentagem = Math.round(settings.voz * 100);
          const detalhe = settings.silenciado
            ? t("call.stage.mutedByYou")
            : porcentagem !== 100
              ? t("call.stage.volumeAt", { percent: porcentagem })
              : "";
          const cameraRemota = Boolean(
            person.camera && camerasRemotas[person.id],
          );
          return (
            <article
              key={person.id}
              className={`participant ${settings.silenciado ? "is-silenced" : ""} ${
                speaking.has(person.id) ? "is-speaking" : ""
              } ${cameraRemota ? "is-camera" : ""} ${
                !cameraRemota && person.botoes?.length ? "tem-botoes" : ""
              }`}
              data-testid={`participante-${person.id}`}
              data-participante={person.id}
              data-moderacao=""
              data-alvo-id={person.id}
              data-alvo-conta={person.contaId ?? ""}
              data-alvo-nome={person.nome}
              data-alvo-tag={person.usuario ?? person.nome}
              data-alvo-online="1"
              data-alvo-bot={person.bot ? "1" : undefined}
              data-alvo-servidor-mudo={person.mudoServidor ? "1" : "0"}
              data-alvo-servidor-surdo={person.surdoServidor ? "1" : "0"}
              data-perfil-usuario={person.usuario ?? person.nome}
              data-perfil-nome={person.nome}
              data-perfil-conta={person.contaId ?? ""}
              data-perfil-avatar={person.avatar ?? ""}
              data-perfil-avatar-mime={person.avatarMime ?? ""}
              data-perfil-bot={person.bot ? "1" : undefined}
              data-perfil-cargo={JSON.stringify(person.cargo ?? null)}
              data-perfil-cargos={JSON.stringify(person.cargos ?? [])}
              data-camera={cameraRemota || undefined}
              data-falando={speaking.has(person.id) || undefined}
            >
              {cameraRemota ? (
                <>
                  <CameraFeed stream={camerasRemotas[person.id] ?? null} />
                  <div className="participant-camera-footer">
                    <strong className="participant-name">
                      {person.nome}
                    </strong>
                    <span
                      className="participant-state participant-camera-state"
                      data-testid={`estado-camera-${person.id}`}
                    >
                      <span
                        className={`control-icon ${
                          person.surdo || person.mudo ? "is-off" : "is-on"
                        }`}
                      >
                        {descrever(person)}
                      </span>
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <EfeitoNoCard efeito={tocando[person.id]} />
                  <UserAvatar
                    name={person.nome}
                    avatar={person.avatar}
                    avatarMime={person.avatarMime}
                    speaking={speaking.has(person.id)}
                    colorIndex={indice}
                  />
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
                    aria-label={t("call.stage.volumeOf", {
                      nome: person.nome,
                    })}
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
                      className={`control-icon ${person.surdo || person.mudo ? "is-off" : "is-on"} ${person.bot ? "is-bot" : ""} `}
                    >
                      {descrever(person)}
                    </span>
                  </span>
                </>
              )}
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
