import { useCallback, useEffect, useRef, useState } from "react";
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
import { Icone } from "@/components/Icon";
import { VpnBadge } from "@/features/vpn/VpnBadge";
import { useVpn } from "@/stores/vpn";
import { dispositivoMovel } from "@/lib/device";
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
interface DestaqueDoPalcoProps {
  tipo: "camera" | "pessoa";
  id: string;
  nome: string;
  local: boolean;
  stream?: MediaStream | null;
  avatar?: string | null;
  avatarMime?: string | null;
  mudo: boolean;
  surdo: boolean;
  compartilhando: boolean;
  falando: boolean;
  person?: Participant;
  vpn?: boolean;
  vpnIp?: string | null;
  aoAbrirVolume: (peerId: string, nome: string, ancora: DOMRect) => void;
}

/** Main tile in Focus/Cinema: camera, active speaker or the local participant. */
function DestaqueDoPalco({
  tipo,
  id,
  nome,
  local,
  stream,
  avatar,
  avatarMime,
  mudo,
  surdo,
  compartilhando,
  falando,
  person,
  vpn = false,
  vpnIp = null,
  aoAbrirVolume,
}: DestaqueDoPalcoProps) {
  const { t } = useTranslation();
  const camera = tipo === "camera" && Boolean(stream);
  return (
    <article
      className={`stage-featured ${camera ? "is-camera" : "is-pessoa"}`}
      data-testid="destaque-do-palco"
      data-destaque-id={id}
    >
      {vpn && (
        <span className="participant-vpn">
          <VpnBadge ip={vpnIp} />
        </span>
      )}
      {camera ? (
        <CameraFeed stream={stream ?? null} espelhado={local} />
      ) : (
        <>
          <UserAvatar
            name={nome}
            avatar={avatar}
            avatarMime={avatarMime}
            speaking={falando}
          />
          {falando && (
            <div className="speaking-wave">
              <i />
              <i />
              <i />
            </div>
          )}
        </>
      )}
      {local && camera && <AjustesDaCamera />}
      {!local && person && (
        <div className="stage-featured-actions">
          <button
            type="button"
            className="participant-volume"
            title={t("call.stage.volumeOf", { nome })}
            aria-label={t("call.stage.volumeOf", { nome })}
            onClick={(event) =>
              aoAbrirVolume(
                id,
                nome,
                event.currentTarget.getBoundingClientRect(),
              )
            }
          >
            ◍
          </button>
          <button
            type="button"
            className="participant-shake"
            title={t("call.stage.callAttention", { nome })}
            aria-label={t("call.stage.callAttention", { nome })}
            onClick={() => chamarAtencao(id)}
          >
            <PiVibrate size="14px" />
          </button>
        </div>
      )}
      <div className="stage-featured-footer">
        <strong>{nome}</strong>
        <span
          className={`control-icon ${surdo || mudo ? "is-off" : "is-on"}`}
        >
          {descrever({ mudo, surdo, compartilhando })}
        </span>
      </div>
    </article>
  );
}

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
  const vpnCode = useVpn((state) => state.code);
  const vpnPhase = useVpn((state) => state.phase);
  const vpnIp = useVpn((state) => state.ownIp);
  const vpnLocal = Boolean(
    room && vpnCode === room.code && vpnPhase === "connected",
  );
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

  const totalPessoas = participantes.length + 1;
  const total =
    totalPessoas + (sharing ? 1 : 0) + transmissoes.length;
  const meuNome = name || t("call.stage.guest");
  const telaAtiva = sharing || transmissoes.length > 0;
  // In Grid, a screen share is one more tile — not a separate board below the grid.
  const preencherGrade = modo === "grade" && Boolean(room);
  const gradeRef = useRef<HTMLDivElement>(null);
  const [gradeLayout, setGradeLayout] = useState({
    colunas: 1,
    largura: 210,
    altura: 131,
    espaco: 10,
  });
  const destaqueRef = useRef<HTMLDivElement>(null);
  const [destaqueSize, setDestaqueSize] = useState<{
    largura: number;
    altura: number;
  } | null>(null);
  const stageRef = useRef<HTMLElement>(null);
  const [palcoPos, setPalcoPos] = useState<{
    topo: number;
    centro: number;
    acoesBottom: number;
  } | null>(null);
  const [controlesOciosos, setControlesOciosos] = useState(false);
  const [emTelaCheia, setEmTelaCheia] = useState(false);
  const palcoDestacado = useStreaming((state) => state.palcoDestacado);
  const ociosidadeRef = useRef<number | null>(null);
  const sobreControlesRef = useRef(false);

  const limparOciosidade = useCallback(() => {
    if (ociosidadeRef.current !== null) {
      window.clearTimeout(ociosidadeRef.current);
      ociosidadeRef.current = null;
    }
  }, []);

  const agendarOcultacao = useCallback(() => {
    limparOciosidade();
    // With the pointer over the controls themselves, they stay put: hiding
    // under the pointer would make the buttons impossible to click.
    if (sobreControlesRef.current) return;
    ociosidadeRef.current = window.setTimeout(() => {
      ociosidadeRef.current = null;
      setControlesOciosos(true);
    }, 2500);
  }, [limparOciosidade]);

  const acordarControles = useCallback(() => {
    setControlesOciosos(false);
    agendarOcultacao();
  }, [agendarOcultacao]);

  useEffect(() => () => limparOciosidade(), [limparOciosidade]);

  useEffect(() => {
    const palco = stageRef.current;
    const doc = palco?.ownerDocument ?? document;
    const sincronizar = () =>
      setEmTelaCheia(Boolean(doc.fullscreenElement?.contains(palco)));
    doc.addEventListener("fullscreenchange", sincronizar);
    sincronizar();
    return () => doc.removeEventListener("fullscreenchange", sincronizar);
  }, []);

  const alternarTelaCheia = useCallback(async () => {
    const palco = stageRef.current;
    if (!palco) return;
    const doc = palco.ownerDocument;
    // In the app, the whole content column goes fullscreen so the call dock
    // travels with the stage. The detached window has no column: the stage is
    // the whole screen by itself.
    const alvo = palco.closest<HTMLElement>(".main-content") ?? palco;
    try {
      if (doc.fullscreenElement) await doc.exitFullscreen();
      else await alvo.requestFullscreen();
    } catch (failure) {
      console.warn("Fullscreen refused:", failure);
    }
  }, []);

  useEffect(() => {
    if (!preencherGrade) return;
    const elemento = gradeRef.current;
    if (!elemento) return;
    const janelaDoElemento = elemento.ownerDocument.defaultView ?? window;

    const calcular = () => {
      const estilo = janelaDoElemento.getComputedStyle(elemento);
      const espaco = parseFloat(estilo.columnGap) || 10;
      // The grid width is computed from the layout; measure the stage instead,
      // otherwise the ResizeObserver sees its own shrinking width and collapses to 1 column.
      const referencia = elemento.parentElement ?? elemento;
      const disponivelW =
        referencia.clientWidth -
        (parseFloat(estilo.paddingLeft) || 0) -
        (parseFloat(estilo.paddingRight) || 0);
      const disponivelH =
        elemento.clientHeight -
        (parseFloat(estilo.paddingTop) || 0) -
        (parseFloat(estilo.paddingBottom) || 0);
      if (!disponivelW || !disponivelH || !total) return;
      const proporcao = 16 / 10;
      // Discord-like cap: 3 people are 2+1, 4 are 2x2, 5–6 are 3x2, 7–9 are 3x3.
      // Without this, a very wide browser window stretched them into a single row.
      const maxColunas = Math.max(1, Math.ceil(Math.sqrt(total)));
      let melhor = {
        colunas: 1,
        largura: 0,
        altura: 0,
        espaco,
        valor: -Infinity,
      };
      for (
        let colunas = 1;
        colunas <= Math.min(total, maxColunas);
        colunas += 1
      ) {
        const linhas = Math.ceil(total / colunas);
        const maxW = (disponivelW - (colunas - 1) * espaco) / colunas;
        const maxH = (disponivelH - (linhas - 1) * espaco) / linhas;
        if (maxW <= 0 || maxH <= 0) continue;
        const largura = Math.min(maxW, maxH * proporcao);
        const altura = largura / proporcao;
        if (largura <= 0 || altura <= 0) continue;
        const valor = largura * altura;
        if (valor > melhor.valor)
          melhor = { colunas, largura, altura, espaco, valor };
      }
      const largura = Math.max(1, Math.floor(melhor.largura));
      const altura = Math.max(1, Math.floor(largura / proporcao));
      const colunas = melhor.colunas;
      setGradeLayout((anterior) =>
        anterior.colunas === colunas &&
        anterior.largura === largura &&
        anterior.altura === altura &&
        anterior.espaco === espaco
          ? anterior
          : { colunas, largura, altura, espaco },
      );
    };

    calcular();
    const Observador = janelaDoElemento.ResizeObserver ?? ResizeObserver;
    const observador = new Observador(calcular);
    observador.observe(elemento.parentElement ?? elemento);
    observador.observe(elemento);
    janelaDoElemento.addEventListener("resize", calcular);
    return () => {
      observador.disconnect();
      janelaDoElemento.removeEventListener("resize", calcular);
    };
  }, [preencherGrade, total, room?.code]);

  const temDestaque = Boolean(
    !telaAtiva && modo !== "grade" && room,
  );

  // The main tile in Focus/Cinema keeps the same 16:10 proportion as the grid
  // cards and stays centered in the free area; the participant strip below
  // keeps its own height.
  useEffect(() => {
    const area = destaqueRef.current;
    if (!area) return;
    const janelaDoElemento = area.ownerDocument.defaultView ?? window;

    const calcular = () => {
      const disponivelW = area.clientWidth;
      const disponivelH = area.clientHeight;
      if (!disponivelW || !disponivelH) return;
      const proporcao = 16 / 10;
      const largura = Math.min(disponivelW, disponivelH * proporcao);
      const altura = largura / proporcao;
      const medida = {
        largura: Math.max(1, Math.floor(largura)),
        altura: Math.max(1, Math.floor(altura)),
      };
      setDestaqueSize((anterior) =>
        anterior &&
        anterior.largura === medida.largura &&
        anterior.altura === medida.altura
          ? anterior
          : medida,
      );
    };

    calcular();
    const Observador = janelaDoElemento.ResizeObserver ?? ResizeObserver;
    const observador = new Observador(calcular);
    observador.observe(area);
    janelaDoElemento.addEventListener("resize", calcular);
    return () => {
      observador.disconnect();
      janelaDoElemento.removeEventListener("resize", calcular);
    };
  }, [temDestaque, modo]);

  // The stage controls float over the top of the screen, above the header. They
  // are fixed so the content area (which clips its overflow in the video modes)
  // cannot cut them; the stage position is measured to keep the same offset.
  useEffect(() => {
    const palco = stageRef.current;
    if (!palco) return;
    const janelaDoElemento = palco.ownerDocument.defaultView ?? window;

    const medir = () => {
      const retangulo = palco.getBoundingClientRect();
      // The pop-out/fullscreen buttons sit at the right edge, level with the
      // center of the dock. The dock is outside the stage, so measure it.
      const dock = palco.ownerDocument.querySelector<HTMLElement>(
        ".app-shell .main-content > .call-controls .control-dock",
      );
      const dockRect = dock?.getBoundingClientRect();
      const acoesBottom = dockRect
        ? Math.max(
            0,
            Math.round(
              retangulo.bottom -
                (dockRect.top + dockRect.height / 2) -
                18,
            ),
          )
        : 30;
      const medida = {
        topo: Math.round(retangulo.top),
        centro: Math.round(retangulo.left + retangulo.width / 2),
        acoesBottom,
      };
      setPalcoPos((anterior) =>
        anterior &&
        anterior.topo === medida.topo &&
        anterior.centro === medida.centro &&
        anterior.acoesBottom === medida.acoesBottom
          ? anterior
          : medida,
      );
    };

    medir();
    const Observador = janelaDoElemento.ResizeObserver ?? ResizeObserver;
    const observador = new Observador(medir);
    observador.observe(palco);
    janelaDoElemento.addEventListener("resize", medir);
    janelaDoElemento.addEventListener("scroll", medir, true);
    return () => {
      observador.disconnect();
      janelaDoElemento.removeEventListener("resize", medir);
      janelaDoElemento.removeEventListener("scroll", medir, true);
    };
  }, [modo, telaAtiva]);

  if (!room) return null;

  const cameraPropria = cameraLigada && Boolean(cameraLocal);

  // Discord-like Focus: the tile follows the active speaker. When the voice stops,
  // the last speaker stays featured until someone else speaks. Before anyone speaks,
  // we keep the normal grid instead of arbitrarily promoting the first participant.
  const ultimoFalante = useRef<string | null>(null);
  useEffect(() => {
    const atuais = [...speaking];
    if (atuais.length) {
      ultimoFalante.current =
        atuais.find((id) => id !== SELF) ?? (atuais.includes(SELF) ? SELF : null);
    }
    const id = ultimoFalante.current;
    if (id && id !== SELF && !participantes.some((person) => person.id === id))
      ultimoFalante.current = null;
  }, [speaking, participantes]);

  const falanteAtual = speaking.has(SELF)
    ? SELF
    : (participantes.find((person) => speaking.has(person.id))?.id ?? null);
  // Until anyone speaks, the local participant is the stable fallback — never the
  // first remote person in the list.
  const falanteId = falanteAtual ?? ultimoFalante.current ?? SELF;
  const falanteRemoto =
    falanteId && falanteId !== SELF
      ? (participantes.find((person) => person.id === falanteId) ?? null)
      : null;
  const falanteLocal = falanteId === SELF;

  let destaque: DestaqueDoPalcoProps | null = null;
  if (!telaAtiva && modo !== "grade" && falanteId) {
    if (falanteLocal) {
      destaque = {
        tipo: cameraPropria && cameraLocal ? "camera" : "pessoa",
        id: meuId ?? "local",
        nome: meuNome,
        local: true,
        stream: cameraPropria ? cameraLocal : null,
        avatar: perfil?.avatar ?? null,
        avatarMime: perfil?.avatarMime ?? null,
        mudo: muted,
        surdo: deafened,
        compartilhando: sharing,
        falando: speaking.has(SELF),
        vpn: vpnLocal,
        vpnIp: vpnLocal ? vpnIp : null,
        aoAbrirVolume,
      };
    } else if (falanteRemoto) {
      const cameraRemota = falanteRemoto.camera
        ? (camerasRemotas[falanteRemoto.id] ?? null)
        : null;
      destaque = {
        tipo: cameraRemota ? "camera" : "pessoa",
        id: falanteRemoto.id,
        nome: falanteRemoto.nome,
        local: false,
        stream: cameraRemota,
        avatar: falanteRemoto.avatar ?? null,
        avatarMime: falanteRemoto.avatarMime ?? null,
        mudo: falanteRemoto.mudo,
        surdo: falanteRemoto.surdo,
        compartilhando: falanteRemoto.compartilhando,
        falando: speaking.has(falanteRemoto.id),
        person: falanteRemoto,
        vpn: Boolean(falanteRemoto.vpn),
        vpnIp: falanteRemoto.vpnIp ?? null,
        aoAbrirVolume,
      };
    }
  }

  return (
    <section
      ref={stageRef}
      className={`voice-stage${destaque ? " has-featured" : ""}${preencherGrade ? " has-grid-fill" : ""}${controlesOciosos ? " controles-ociosos" : ""}`}
      aria-labelledby="voiceStageTitle"
      onPointerEnter={acordarControles}
      onPointerMove={() => {
        if (!sobreControlesRef.current) acordarControles();
      }}
      onPointerLeave={() => {
        limparOciosidade();
        setControlesOciosos(false);
      }}
      style={
        palcoPos === null
          ? undefined
          : ({
              "--palco-topo": `${palcoPos.topo}px`,
              "--palco-centro": `${palcoPos.centro}px`,
              "--acoes-bottom": `${palcoPos.acoesBottom}px`,
            } as React.CSSProperties)
      }
    >
      <div className="section-heading stage-heading">
        <div>
          <span className="eyebrow">{t("call.stage.liveNow")}</span>
          <h3 id="voiceStageTitle">
            <span data-testid="contagem">{totalPessoas}</span>{" "}
            <span>
              {totalPessoas === 1
                ? t("call.stage.onePerson")
                : t("call.stage.manyPeople")}
            </span>
          </h3>
        </div>
        <div
          className="stage-tools"
          onPointerEnter={() => {
            sobreControlesRef.current = true;
            setControlesOciosos(false);
            limparOciosidade();
          }}
          onPointerLeave={() => {
            sobreControlesRef.current = false;
            agendarOcultacao();
          }}
        >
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

      {destaque && (
        <div
          ref={destaqueRef}
          className="stage-featured-area"
          data-testid="area-destaque"
          style={
            destaqueSize
              ? ({
                  "--destaque-largura": `${destaqueSize.largura}px`,
                  "--destaque-altura": `${destaqueSize.altura}px`,
                } as React.CSSProperties)
              : undefined
          }
        >
          <DestaqueDoPalco {...destaque} />
        </div>
      )}

      <div
        ref={gradeRef}
        className="participant-grid"
        data-testid="grade-de-participantes"
        style={
          preencherGrade
            ? ({
                "--card-largura": `${gradeLayout.largura}px`,
                "--card-altura": `${gradeLayout.altura}px`,
                "--grade-largura": `${
                  gradeLayout.colunas * gradeLayout.largura +
                  (gradeLayout.colunas - 1) * gradeLayout.espaco
                }px`,
              } as React.CSSProperties)
            : undefined
        }
      >
        {!destaque?.local && (
        <article
          className={`participant ${cameraPropria ? "is-camera" : ""} ${
            speaking.has(SELF) ? "is-speaking" : ""
          }`}
          data-testid="participante-local"
          data-local=""
          data-camera={cameraPropria || undefined}
          data-falando={speaking.has(SELF) || undefined}
        >
          {vpnLocal && (
            <span className="participant-vpn">
              <VpnBadge ip={vpnIp} />
            </span>
          )}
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
        )}

        {participantes.map((person, indice) => {
          if (destaque?.id === person.id) return null;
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
              data-camera={cameraRemota || undefined}
              data-falando={speaking.has(person.id) || undefined}
            >
              {person.vpn && (
                <span className="participant-vpn">
                  <VpnBadge ip={person.vpnIp} />
                </span>
              )}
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

                  {preencherGrade && detalhe && (
                    <span
                      className="participant-volume-info"
                      data-testid={`volume-info-${person.id}`}
                    >
                      {detalhe}
                    </span>
                  )}

                  <span className="participant-state">
                    {!preencherGrade && detalhe && ` · ${detalhe}`}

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

        {preencherGrade && sharing && (
          <div
            className="participant grid-media"
            data-testid="midia-na-grade-local"
          >
            <PreviaLocal />
          </div>
        )}
        {preencherGrade &&
          transmissoes.map((peerId, indice) => (
            <div
              className="participant grid-media"
              key={`midia-${peerId}`}
              data-testid={`midia-na-grade-${peerId}`}
            >
              <VideoRemoto
                peerId={peerId}
                nome={
                  participantes.find((p) => p.id === peerId)?.nome ??
                  t("call.stage.participant")
                }
                aoAbrirVolume={aoAbrirVolume}
              />
            </div>
          ))}
      </div>

      {!preencherGrade && (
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
      )}

      {!dispositivoMovel() && !palcoDestacado && (
        <div
          className="stage-corner-actions"
          onPointerEnter={() => {
            sobreControlesRef.current = true;
            setControlesOciosos(false);
            limparOciosidade();
          }}
          onPointerLeave={() => {
            sobreControlesRef.current = false;
            agendarOcultacao();
          }}
        >
          {!emTelaCheia && (
            <button
              type="button"
              className="stage-action"
              title={t("call.stage.detach")}
              aria-label={t("call.stage.detach")}
              data-testid="destacar-palco"
              onClick={() => useStreaming.getState().destacarPalco()}
            >
              <Icone nome="destacar" tamanho={15} />
            </button>
          )}
          <button
            type="button"
            className="stage-action"
            title={
              emTelaCheia
                ? t("call.stage.exitFullscreen")
                : t("call.stage.fullscreen")
            }
            aria-label={
              emTelaCheia
                ? t("call.stage.exitFullscreen")
                : t("call.stage.fullscreen")
            }
            data-testid="tela-cheia-do-palco"
            onClick={() => void alternarTelaCheia()}
          >
            <Icone nome={emTelaCheia ? "reduzir" : "expandir"} tamanho={15} />
          </button>
        </div>
      )}
    </section>
  );
}
