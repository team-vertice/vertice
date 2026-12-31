import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SELF, useSpeaking } from "@/hooks/useSpeaking";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { EffectIcon } from "@/features/effects/EffectIcon";
import {
  useEffects,
  type EffectOnCard as EffectOnCardType,
} from "@/stores/effects";
import { useStreaming } from "@/stores/streaming";
import { useCamera } from "@/stores/camera";
import type { ViewMode, Participant } from "@/types/domain";
import { LocalPreview } from "@/features/screenshare/LocalPreview";
import { RemoteVideo } from "./RemoteVideo";
import { BotButtons } from "./BotButtons";
import { CameraSettings } from "./CameraSettings";
import { StatusIcons } from "@/components/Icons/status";
import { UserAvatar } from "@/components/UserAvatar";
import { Icon } from "@/components/Icon";
import { VpnBadge } from "@/features/vpn/VpnBadge";
import { useVpn } from "@/stores/vpn";
import { isMobileDevice } from "@/lib/device";
import { AiOutlineDisconnect } from "react-icons/ai";
import { PiVibrate } from "react-icons/pi";
import { callAttention } from "@/lib/runtime";

interface Props {
  onOpenVolume: (peerId: string, name: string, anchor: DOMRect) => void;
}

const viewModes: {
  value: ViewMode;
  icon: string;
  labelKey:
    | "call.stage.grid"
    | "call.stage.highlight"
    | "call.stage.broadcastOnly";
}[] = [
  { value: "grid", icon: "▦", labelKey: "call.stage.grid" },
  { value: "spotlight", icon: "▤", labelKey: "call.stage.highlight" },
  { value: "stream", icon: "▣", labelKey: "call.stage.broadcastOnly" },
];

function describeParticipant(person: Partial<Participant>) {
  if (person.connection === "failed")
    return <AiOutlineDisconnect size="12px" />;
  return (
    <StatusIcons
      participantId={person.id}
      muted={person.muted}
      deafened={person.deafened}
      sharing={person.sharing}
    />
  );
}

/** Camera video inside the participant card; the name is the only overlay. */
function CameraFeed({
  stream,
  mirrored = false,
}: {
  stream: MediaStream | null;
  mirrored?: boolean;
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
      className={`participant-camera${mirrored ? " is-local" : ""}`}
      autoPlay
      playsInline
      muted
    />
  );
}

/**
 * The effect that the person just touched, on top of their card.
 */
interface FeaturedStageProps {
  type: "camera" | "person";
  id: string;
  name: string;
  local: boolean;
  stream?: MediaStream | null;
  avatar?: string | null;
  avatarMime?: string | null;
  muted: boolean;
  deafened: boolean;
  sharing: boolean;
  speaking: boolean;
  person?: Participant;
  vpn?: boolean;
  vpnIp?: string | null;
  onOpenVolume: (peerId: string, name: string, anchor: DOMRect) => void;
}

/** Main tile in Focus/Cinema: camera, active speaker or the local participant. */
function FeaturedStage({
  type,
  id,
  name,
  local,
  stream,
  avatar,
  avatarMime,
  muted,
  deafened,
  sharing,
  speaking,
  person,
  vpn = false,
  vpnIp = null,
  onOpenVolume,
}: FeaturedStageProps) {
  const { t } = useTranslation();
  const camera = type === "camera" && Boolean(stream);
  return (
    <article
      className={`stage-featured ${camera ? "is-camera" : "is-person"}`}
      data-testid="stage-highlight"
      data-featured-id={id}
    >
      {vpn && (
        <span className="participant-vpn">
          <VpnBadge ip={vpnIp} />
        </span>
      )}
      {camera ? (
        <CameraFeed stream={stream ?? null} mirrored={local} />
      ) : (
        <>
          <UserAvatar
            name={name}
            avatar={avatar}
            avatarMime={avatarMime}
            speaking={speaking}
          />
          {speaking && (
            <div className="speaking-wave">
              <i />
              <i />
              <i />
            </div>
          )}
        </>
      )}
      {local && camera && <CameraSettings />}
      {!local && person && (
        <div className="stage-featured-actions">
          <button
            type="button"
            className="participant-volume"
            title={t("call.stage.volumeOf", { nome: name })}
            aria-label={t("call.stage.volumeOf", { nome: name })}
            onClick={(event) =>
              onOpenVolume(
                id,
                name,
                event.currentTarget.getBoundingClientRect(),
              )
            }
          >
            ◍
          </button>
          <button
            type="button"
            className="participant-shake"
            title={t("call.stage.callAttention", { nome: name })}
            aria-label={t("call.stage.callAttention", { nome: name })}
            onClick={() => callAttention(id)}
          >
            <PiVibrate size="14px" />
          </button>
        </div>
      )}
      <div className="stage-featured-footer">
        <strong>{name}</strong>
        <span
          className={`control-icon ${deafened || muted ? "is-off" : "is-on"}`}
        >
          {describeParticipant({ id, muted: muted, deafened: deafened, sharing: sharing })}
        </span>
      </div>
    </article>
  );
}

function EffectOnCard({ effect }: { effect?: EffectOnCardType }) {
  if (!effect) return null;
  return (
    <span
      key={effect.tap}
      className="participant-effect"
      title={effect.text}
      data-testid="effect-in-card"
    >
      <EffectIcon icon={effect.icon} />
    </span>
  );
}

export function VoiceStage({ onOpenVolume }: Props) {
  const { t } = useTranslation();
  const { participants: participants, name, room, myId: myId, profile: profile } = useCall();
  const vpnCode = useVpn((state) => state.code);
  const vpnPhase = useVpn((state) => state.phase);
  const vpnIp = useVpn((state) => state.ownIp);
  const vpnLocal = Boolean(
    room && vpnCode === room.code && vpnPhase === "connected",
  );
  const playing = useEffects((state) => state.playing);
  const { streams, mode, setMode } = useStreaming();
  const sharing = useStreaming((state) => state.sharing);
  const muted = useAudio((state) => state.muted);
  const deafened = useAudio((state) => state.deafened);
  const speaking = useSpeaking();
  const volumesOf = useAudio((state) => state.volumesOf);
  useAudio((state) => state.volumes); // monitors local adjustments
  const cameraEnabled = useCamera((state) => state.enabled);
  const localCamera = useCamera((state) => state.local);
  const remoteCameras = useCamera((state) => state.remoteStreams);

  const totalPeople = participants.length + 1;
  const total =
    totalPeople + (sharing ? 1 : 0) + streams.length;
  const myName = name || t("call.stage.guest");
  const screenActive = sharing || streams.length > 0;
  // In Grid, a screen share is one more tile — not a separate board below the grid.
  const fillGrid = mode === "grid" && Boolean(room);
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridLayout, setGridLayout] = useState({
    columns: 1,
    width: 210,
    height: 131,
    gap: 10,
  });
  const featuredRef = useRef<HTMLDivElement>(null);
  const [featuredSize, setFeaturedSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const stageRef = useRef<HTMLElement>(null);
  const [stagePosition, setStagePosition] = useState<{
    top: number;
    center: number;
    actionsBottom: number;
  } | null>(null);
  const [idleControls, setIdleControls] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const stageDetached = useStreaming((state) => state.stageDetached);
  const idleTimerRef = useRef<number | null>(null);
  const overControlsRef = useRef(false);

  const clearIdle = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearIdle();
    // With the pointer over the controls themselves, they stay put: hiding
    // under the pointer would make the buttons impossible to click.
    if (overControlsRef.current) return;
    idleTimerRef.current = window.setTimeout(() => {
      idleTimerRef.current = null;
      setIdleControls(true);
    }, 2500);
  }, [clearIdle]);

  const wakeControls = useCallback(() => {
    setIdleControls(false);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => () => clearIdle(), [clearIdle]);

  useEffect(() => {
    const stage = stageRef.current;
    const doc = stage?.ownerDocument ?? document;
    const sync = () =>
      setFullscreen(Boolean(doc.fullscreenElement?.contains(stage)));
    doc.addEventListener("fullscreenchange", sync);
    sync();
    return () => doc.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage) return;
    const doc = stage.ownerDocument;
    // In the app, the whole content column goes fullscreen so the call dock
    // travels with the stage. The detached window has no column: the stage is
    // the whole screen by itself.
    const target = stage.closest<HTMLElement>(".main-content") ?? stage;
    try {
      if (doc.fullscreenElement) await doc.exitFullscreen();
      else await target.requestFullscreen();
    } catch (failure) {
      console.warn("Fullscreen refused:", failure);
    }
  }, []);

  useEffect(() => {
    if (!fillGrid) return;
    const element = gridRef.current;
    if (!element) return;
    const elementWindow = element.ownerDocument.defaultView ?? window;

    const calculate = () => {
      const style = elementWindow.getComputedStyle(element);
      const gap = parseFloat(style.columnGap) || 10;
      // The grid width is computed from the layout; measure the stage instead,
      // otherwise the ResizeObserver sees its own shrinking width and collapses to 1 column.
      const reference = element.parentElement ?? element;
      const availableWidth =
        reference.clientWidth -
        (parseFloat(style.paddingLeft) || 0) -
        (parseFloat(style.paddingRight) || 0);
      const availableHeight =
        element.clientHeight -
        (parseFloat(style.paddingTop) || 0) -
        (parseFloat(style.paddingBottom) || 0);
      if (!availableWidth || !availableHeight || !total) return;
      const ratio = 16 / 10;
      // Discord-like cap: 3 people are 2+1, 4 are 2x2, 5–6 are 3x2, 7–9 are 3x3.
      // Without this, a very wide browser window stretched them into a single row.
      const maxColumns = Math.max(1, Math.ceil(Math.sqrt(total)));
      let best = {
        columns: 1,
        width: 0,
        height: 0,
        gap,
        value: -Infinity,
      };
      for (
        let columns = 1;
        columns <= Math.min(total, maxColumns);
        columns += 1
      ) {
        const rows = Math.ceil(total / columns);
        const maxW = (availableWidth - (columns - 1) * gap) / columns;
        const maxH = (availableHeight - (rows - 1) * gap) / rows;
        if (maxW <= 0 || maxH <= 0) continue;
        const width = Math.min(maxW, maxH * ratio);
        const height = width / ratio;
        if (width <= 0 || height <= 0) continue;
        const value = width * height;
        if (value > best.value)
          best = { columns, width, height, gap, value };
      }
      const width = Math.max(1, Math.floor(best.width));
      const height = Math.max(1, Math.floor(width / ratio));
      const columns = best.columns;
      setGridLayout((previous) =>
        previous.columns === columns &&
        previous.width === width &&
        previous.height === height &&
        previous.gap === gap
          ? previous
          : { columns, width, height, gap },
      );
    };

    calculate();
    const ObserverImpl = elementWindow.ResizeObserver ?? ResizeObserver;
    const observer = new ObserverImpl(calculate);
    observer.observe(element.parentElement ?? element);
    observer.observe(element);
    elementWindow.addEventListener("resize", calculate);
    return () => {
      observer.disconnect();
      elementWindow.removeEventListener("resize", calculate);
    };
  }, [fillGrid, total, room?.code]);

  const hasFeatured = Boolean(
    !screenActive && mode !== "grid" && room,
  );

  // The main tile in Focus/Cinema keeps the same 16:10 proportion as the grid
  // cards and stays centered in the free area; the participant strip below
  // keeps its own height.
  useEffect(() => {
    const area = featuredRef.current;
    if (!area) return;
    const elementWindow = area.ownerDocument.defaultView ?? window;

    const calculate = () => {
      const availableWidth = area.clientWidth;
      const availableHeight = area.clientHeight;
      if (!availableWidth || !availableHeight) return;
      const ratio = 16 / 10;
      const width = Math.min(availableWidth, availableHeight * ratio);
      const height = width / ratio;
      const measurement = {
        width: Math.max(1, Math.floor(width)),
        height: Math.max(1, Math.floor(height)),
      };
      setFeaturedSize((previous) =>
        previous &&
        previous.width === measurement.width &&
        previous.height === measurement.height
          ? previous
          : measurement,
      );
    };

    calculate();
    const ObserverImpl = elementWindow.ResizeObserver ?? ResizeObserver;
    const observer = new ObserverImpl(calculate);
    observer.observe(area);
    elementWindow.addEventListener("resize", calculate);
    return () => {
      observer.disconnect();
      elementWindow.removeEventListener("resize", calculate);
    };
  }, [hasFeatured, mode]);

  // The stage controls float over the top of the screen, above the header. They
  // are fixed so the content area (which clips its overflow in the video modes)
  // cannot cut them; the stage position is measured to keep the same offset.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const elementWindow = stage.ownerDocument.defaultView ?? window;

    const measure = () => {
      const rect = stage.getBoundingClientRect();
      // The pop-out/fullscreen buttons sit at the right edge, level with the
      // center of the dock. The dock is outside the stage, so measure it.
      const dock = stage.ownerDocument.querySelector<HTMLElement>(
        ".app-shell .main-content > .call-controls .control-dock",
      );
      const dockRect = dock?.getBoundingClientRect();
      const actionsBottom = dockRect
        ? Math.max(
            0,
            Math.round(
              rect.bottom -
                (dockRect.top + dockRect.height / 2) -
                18,
            ),
          )
        : 30;
      const measurement = {
        top: Math.round(rect.top),
        center: Math.round(rect.left + rect.width / 2),
        actionsBottom,
      };
      setStagePosition((previous) =>
        previous &&
        previous.top === measurement.top &&
        previous.center === measurement.center &&
        previous.actionsBottom === measurement.actionsBottom
          ? previous
          : measurement,
      );
    };

    measure();
    const ObserverImpl = elementWindow.ResizeObserver ?? ResizeObserver;
    const observer = new ObserverImpl(measure);
    observer.observe(stage);
    elementWindow.addEventListener("resize", measure);
    elementWindow.addEventListener("scroll", measure, true);
    return () => {
      observer.disconnect();
      elementWindow.removeEventListener("resize", measure);
      elementWindow.removeEventListener("scroll", measure, true);
    };
  }, [mode, screenActive]);

  if (!room) return null;

  const ownCamera = cameraEnabled && Boolean(localCamera);

  // Discord-like Focus: the tile follows the active speaker. When the voice stops,
  // the last speaker stays featured until someone else speaks. Before anyone speaks,
  // we keep the normal grid instead of arbitrarily promoting the first participant.
  const lastSpeaker = useRef<string | null>(null);
  useEffect(() => {
    const currentSpeakers = [...speaking];
    if (currentSpeakers.length) {
      lastSpeaker.current =
        currentSpeakers.find((id) => id !== SELF) ?? (currentSpeakers.includes(SELF) ? SELF : null);
    }
    const id = lastSpeaker.current;
    if (id && id !== SELF && !participants.some((person) => person.id === id))
      lastSpeaker.current = null;
  }, [speaking, participants]);

  const currentSpeaker = speaking.has(SELF)
    ? SELF
    : (participants.find((person) => speaking.has(person.id))?.id ?? null);
  // Until anyone speaks, the local participant is the stable fallback — never the
  // first remote person in the list.
  const speakerId = currentSpeaker ?? lastSpeaker.current ?? SELF;
  const remoteSpeaker =
    speakerId && speakerId !== SELF
      ? (participants.find((person) => person.id === speakerId) ?? null)
      : null;
  const localSpeaker = speakerId === SELF;

  let featured: FeaturedStageProps | null = null;
  if (!screenActive && mode !== "grid" && speakerId) {
    if (localSpeaker) {
      featured = {
        type: ownCamera && localCamera ? "camera" : "person",
        id: myId ?? "local",
        name: myName,
        local: true,
        stream: ownCamera ? localCamera : null,
        avatar: profile?.avatar ?? null,
        avatarMime: profile?.avatarMime ?? null,
        muted: muted,
        deafened: deafened,
        sharing: sharing,
        speaking: speaking.has(SELF),
        vpn: vpnLocal,
        vpnIp: vpnLocal ? vpnIp : null,
        onOpenVolume,
      };
    } else if (remoteSpeaker) {
      const remoteCamera = remoteSpeaker.camera
        ? (remoteCameras[remoteSpeaker.id] ?? null)
        : null;
      featured = {
        type: remoteCamera ? "camera" : "person",
        id: remoteSpeaker.id,
        name: remoteSpeaker.name,
        local: false,
        stream: remoteCamera,
        avatar: remoteSpeaker.avatar ?? null,
        avatarMime: remoteSpeaker.avatarMime ?? null,
        muted: remoteSpeaker.muted,
        deafened: remoteSpeaker.deafened,
        sharing: remoteSpeaker.sharing,
        speaking: speaking.has(remoteSpeaker.id),
        person: remoteSpeaker,
        vpn: Boolean(remoteSpeaker.vpn),
        vpnIp: remoteSpeaker.vpnIp ?? null,
        onOpenVolume,
      };
    }
  }

  return (
    <section
      ref={stageRef}
      className={`voice-stage${featured ? " has-featured" : ""}${fillGrid ? " has-grid-fill" : ""}${idleControls ? " idle-controls" : ""}`}
      aria-labelledby="voiceStageTitle"
      onPointerEnter={wakeControls}
      onPointerMove={() => {
        if (!overControlsRef.current) wakeControls();
      }}
      onPointerLeave={() => {
        clearIdle();
        setIdleControls(false);
      }}
      style={
        stagePosition === null
          ? undefined
          : ({
              "--palco-topo": `${stagePosition.top}px`,
              "--palco-centro": `${stagePosition.center}px`,
              "--acoes-bottom": `${stagePosition.actionsBottom}px`,
            } as React.CSSProperties)
      }
    >
      <div className="section-heading stage-heading">
        <div>
          <span className="eyebrow">{t("call.stage.liveNow")}</span>
          <h3 id="voiceStageTitle">
            <span data-testid="count">{totalPeople}</span>{" "}
            <span>
              {totalPeople === 1
                ? t("call.stage.onePerson")
                : t("call.stage.manyPeople")}
            </span>
          </h3>
        </div>
        <div
          className="stage-tools"
          onPointerEnter={() => {
            overControlsRef.current = true;
            setIdleControls(false);
            clearIdle();
          }}
          onPointerLeave={() => {
            overControlsRef.current = false;
            scheduleHide();
          }}
        >
          <div
            className="view-switch"
            role="group"
            aria-label={t("call.stage.viewMode")}
          >
            {viewModes.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`view-button ${mode === item.value ? "active" : ""}`}
                title={t(item.labelKey)}
                aria-label={t(item.labelKey)}
                data-testid={`mode-${item.value}`}
                onClick={() => setMode(item.value)}
              >
                {item.icon}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="shake-all"
            title={t("call.stage.callEveryone")}
            aria-label={t("call.stage.callEveryone")}
            data-testid="call-attention-all"
            disabled={participants.length === 0}
            onClick={() => callAttention()}
          >
            <PiVibrate size="16px" /> {t("call.stage.callEveryoneShort")}
          </button>
          <span className="live-pill">
            <i /> {t("call.stage.live")}
          </span>
        </div>
      </div>

      {featured && (
        <div
          ref={featuredRef}
          className="stage-featured-area"
          data-testid="highlight-area"
          style={
            featuredSize
              ? ({
                  "--destaque-largura": `${featuredSize.width}px`,
                  "--destaque-altura": `${featuredSize.height}px`,
                } as React.CSSProperties)
              : undefined
          }
        >
          <FeaturedStage {...featured} />
        </div>
      )}

      <div
        ref={gridRef}
        className="participant-grid"
        data-testid="participants-grid"
        style={
          fillGrid
            ? ({
                "--card-largura": `${gridLayout.width}px`,
                "--card-altura": `${gridLayout.height}px`,
                "--grade-largura": `${
                  gridLayout.columns * gridLayout.width +
                  (gridLayout.columns - 1) * gridLayout.gap
                }px`,
              } as React.CSSProperties)
            : undefined
        }
      >
        {!featured?.local && (
        <article
          className={`participant ${ownCamera ? "is-camera" : ""} ${
            speaking.has(SELF) ? "is-speaking" : ""
          }`}
          data-testid="participant-local"
          data-local=""
          data-camera={ownCamera || undefined}
          data-speaking={speaking.has(SELF) || undefined}
        >
          {vpnLocal && (
            <span className="participant-vpn">
              <VpnBadge ip={vpnIp} />
            </span>
          )}
          {ownCamera ? (
            <>
              <CameraFeed stream={localCamera} mirrored />
              <CameraSettings />
              <div className="participant-camera-footer">
                <strong className="participant-name">{myName}</strong>
                <span
                  className="participant-state participant-camera-state"
                  data-testid="local-camera-state"
                >
                  <span
                    className={`control-icon ${muted || deafened ? "is-off" : "is-on"}`}
                  >
                    {describeParticipant({
                      id: myId ?? undefined,
                      muted,
                      sharing,
                      deafened,
                    })}
                  </span>
                </span>
              </div>
            </>
          ) : (
            <>
              <EffectOnCard effect={myId ? playing[myId] : undefined} />
              <UserAvatar
                name={myName}
                avatar={profile?.avatar}
                avatarMime={profile?.avatarMime}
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
                {t("call.stage.you", { nome: myName })}
              </strong>
              <span className="participant-state">
                <span
                  className={`control-icon ${muted || deafened ? "is-off" : "is-on"}`}
                >
                  {describeParticipant({
                    id: myId ?? undefined,
                    muted,
                    sharing,
                    deafened,
                  })}
                </span>
              </span>
            </>
          )}
        </article>
        )}

        {participants.map((person, index) => {
          if (featured?.id === person.id) return null;
          const settings = volumesOf(person.name);
          const percentage = Math.round(settings.voz * 100);
          const detail = settings.silenciado
            ? t("call.stage.mutedByYou")
            : percentage !== 100
              ? t("call.stage.volumeAt", { percent: percentage })
              : "";
          const remoteCamera = Boolean(
            person.camera && remoteCameras[person.id],
          );
          return (
            <article
              key={person.id}
              className={`participant ${settings.silenciado ? "is-silenced" : ""} ${
                speaking.has(person.id) ? "is-speaking" : ""
              } ${remoteCamera ? "is-camera" : ""} ${
                !remoteCamera && person.buttons?.length ? "has-buttons" : ""
              }`}
              data-testid={`participant-${person.id}`}
              data-participant={person.id}
              data-moderation=""
              data-target-id={person.id}
              data-target-account-id={person.accountId ?? ""}
              data-target-name={person.name}
              data-target-tag={person.userName ?? person.name}
              data-target-online="1"
              data-target-bot={person.bot ? "1" : undefined}
              data-target-server-muted={person.serverMuted ? "1" : "0"}
              data-target-server-deafened={person.serverDeafened ? "1" : "0"}
              data-camera={remoteCamera || undefined}
              data-speaking={speaking.has(person.id) || undefined}
            >
              {person.vpn && (
                <span className="participant-vpn">
                  <VpnBadge ip={person.vpnIp} />
                </span>
              )}
              {remoteCamera ? (
                <>
                  <CameraFeed stream={remoteCameras[person.id] ?? null} />
                  <div className="participant-camera-footer">
                    <strong className="participant-name">
                      {person.name}
                    </strong>
                    <span
                      className="participant-state participant-camera-state"
                      data-testid={`camera-state-${person.id}`}
                    >
                      <span
                        className={`control-icon ${
                          person.deafened || person.muted ? "is-off" : "is-on"
                        }`}
                      >
                        {describeParticipant(person)}
                      </span>
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <EffectOnCard effect={playing[person.id]} />
                  <UserAvatar
                    name={person.name}
                    avatar={person.avatar}
                    avatarMime={person.avatarMime}
                    speaking={speaking.has(person.id)}
                    colorIndex={index}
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
                    title={t("call.stage.volumeOf", { nome: person.name })}
                    aria-label={t("call.stage.volumeOf", {
                      nome: person.name,
                    })}
                    data-testid={`open-volume-${person.id}`}
                    onClick={(event) =>
                      onOpenVolume(
                        person.id,
                        person.name,
                        event.currentTarget.getBoundingClientRect(),
                      )
                    }
                  >
                    {settings.silenciado ? "⊘" : "◍"}
                  </button>
                  <button
                    type="button"
                    className="participant-shake"
                    title={t("call.stage.callAttention", { nome: person.name })}
                    aria-label={t("call.stage.callAttention", {
                      nome: person.name,
                    })}
                    data-testid={`call-attention-${person.id}`}
                    onClick={() => callAttention(person.id)}
                  >
                    <PiVibrate size="14px" />
                  </button>
                  <strong className="participant-name">
                    {person.name}{" "}
                    {person.bot && (
                      <small className="bot-tag" title={t("call.stage.bot")}>
                        BOT
                      </small>
                    )}{" "}
                  </strong>

                  {person.bot && person.buttons?.length ? (
                    <BotButtons
                      botId={person.id.replace(/^bot:/, "")}
                      name={person.name}
                      buttons={person.buttons}
                    />
                  ) : null}

                  {fillGrid && detail && (
                    <span
                      className="participant-volume-info"
                      data-testid={`volume-info-${person.id}`}
                    >
                      {detail}
                    </span>
                  )}

                  <span className="participant-state">
                    {!fillGrid && detail && ` · ${detail}`}

                    <span
                      className={`control-icon ${person.deafened || person.muted ? "is-off" : "is-on"} ${person.bot ? "is-bot" : ""} `}
                    >
                      {describeParticipant(person)}
                    </span>
                  </span>
                </>
              )}
            </article>
          );
        })}

        {fillGrid && sharing && (
          <div
            className="participant grid-media"
            data-testid="local-grid-media"
          >
            <LocalPreview />
          </div>
        )}
        {fillGrid &&
          streams.map((peerId, index) => (
            <div
              className="participant grid-media"
              key={`midia-${peerId}`}
              data-testid={`grid-media-${peerId}`}
            >
              <RemoteVideo
                peerId={peerId}
                name={
                  participants.find((p) => p.id === peerId)?.name ??
                  t("call.stage.participant")
                }
                onOpenVolume={onOpenVolume}
              />
            </div>
          ))}
      </div>

      {!fillGrid && (
        <div
          className="remote-media-grid"
          aria-live="polite"
          data-testid="streams-grid"
        >
          <LocalPreview />
          {streams.map((peerId) => (
            <RemoteVideo
              key={peerId}
              peerId={peerId}
              name={
                participants.find((p) => p.id === peerId)?.name ??
                t("call.stage.participant")
              }
              onOpenVolume={onOpenVolume}
            />
          ))}
        </div>
      )}

      {!isMobileDevice() && !stageDetached && (
        <div
          className="stage-corner-actions"
          onPointerEnter={() => {
            overControlsRef.current = true;
            setIdleControls(false);
            clearIdle();
          }}
          onPointerLeave={() => {
            overControlsRef.current = false;
            scheduleHide();
          }}
        >
          {!fullscreen && (
            <button
              type="button"
              className="stage-action"
              title={t("call.stage.detach")}
              aria-label={t("call.stage.detach")}
              data-testid="feature-stage"
              onClick={() => useStreaming.getState().detachStage()}
            >
              <Icon name="pop-out" size={15} />
            </button>
          )}
          <button
            type="button"
            className="stage-action"
            title={
              fullscreen
                ? t("call.stage.exitFullscreen")
                : t("call.stage.fullscreen")
            }
            aria-label={
              fullscreen
                ? t("call.stage.exitFullscreen")
                : t("call.stage.fullscreen")
            }
            data-testid="stage-fullscreen"
            onClick={() => void toggleFullscreen()}
          >
            <Icon name={fullscreen ? "collapse" : "expand"} size={15} />
          </button>
        </div>
      )}
    </section>
  );
}
