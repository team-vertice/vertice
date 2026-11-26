import "./EffectsPanel.css";
import "@/components/Panel.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";
import { openMicrophone } from "@/lib/audio/microphoneRecording";
import { startRecording, type Recording } from "@/lib/chat/recorder";
import {
  resizeImage,
  decodeAudio,
  MAX_DURATION_S,
  trimAudio,
  MAX_SIZE,
  playClip,
  initialClip,
  type Snippet,
} from "@/lib/effects/audio";
import { createEffect, removeEffect, playEffect } from "@/lib/effects/client";
import { useCall } from "@/stores/call";
import { useAudio } from "@/stores/audio";
import { useEffects } from "@/stores/effects";
import { ClipEditor } from "./ClipEditor";
import { EffectIcon } from "./EffectIcon";

interface Props {
  /**
 * Rectangle of the button that opened the panel; null when it is closed.
 */
  anchor: DOMRect | null;
  onClose: () => void;
}

const SUGGESTIONS = [
  "🔊",
  "👏",
  "😂",
  "🎺",
  "💥",
  "🔔",
  "😱",
  "🎉",
  "👀",
  "💀",
  "🥁",
  "❤️",
];

function NewEffect({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const [icon, setIcon] = useState<string>("🔊");
  const [text, setText] = useState("");
  // The entire chosen audio; what goes to the server is just the excerpt.
  const [original, setOriginal] = useState<Blob | null>(null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [clip, setClip] = useState<Snippet | null>(null);
  const [listening, setListening] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [remaining, setRemaining] = useState(MAX_DURATION_S);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inProgress = useRef<Recording | null>(null);

  // Closing the panel in the middle of a recording cannot leave the microphone on.
  useEffect(
    () => () => {
      inProgress.current?.cancel();
      stop.current?.();
    },
    [],
  );

  function forgetAudio() {
    stop.current?.();
    setOriginal(null);
    setBuffer(null);
    setClip(null);
  }

  async function loadAudio(blob: Blob) {
    forgetAudio();
    try {
      const decoded = await decodeAudio(blob);
      setOriginal(blob);
      setBuffer(decoded);
      setClip(initialClip(decoded.duration));
    } catch {
      setError(t("effects.newEffect.errors.readAudio"));
    }
  }

  function listen() {
    if (listening) return stop.current?.();
    if (!buffer || !clip) return;
    setListening(true);
    stop.current = playClip(buffer, clip, () => setListening(false));
  }

  async function finish(capture: Recording) {
    if (inProgress.current !== capture) return;
    inProgress.current = null;
    setRecording(null);
    await loadAudio(await capture.stop());
  }

  async function record() {
    setError(null);
    try {
      const capture = await startRecording(openMicrophone);
      inProgress.current = capture;
      setRecording(capture);
      forgetAudio();
      setRemaining(MAX_DURATION_S);
      const start = Date.now();
      const timer = window.setInterval(() => {
        const left =
          MAX_DURATION_S - Math.floor((Date.now() - start) / 1000);
        setRemaining(Math.max(0, left));
        // It went beyond 10 seconds or was stopped in another way: it closes by itself.
        if (left <= 0 || inProgress.current !== capture) {
          clearInterval(timer);
          void finish(capture);
        }
      }, 200);
    } catch {
      setError(t("effects.newEffect.errors.openMic"));
    }
  }

  async function chooseImage(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setIcon(await resizeImage(file));
    } catch {
      setError(t("effects.newEffect.errors.readImage"));
    }
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    await loadAudio(file);
  }

  async function save() {
    if (!original || !buffer || !clip || !text.trim() || !icon.trim())
      return;
    setBusy(true);
    // Entire audio that already fits remains as it is; otherwise, just the section, at WAV.
    const whole = clip.start < 0.01 && clip.end > buffer.duration - 0.01;
    const audio =
      whole &&
      original.type.startsWith("audio/") &&
      original.size <= MAX_SIZE
        ? original
        : await trimAudio(buffer, clip);
    const reason = await createEffect(audio, text.trim(), icon.trim());
    setBusy(false);
    if (reason) setError(reason);
    else onBack();
  }

  const ready =
    Boolean(clip) && text.trim() !== "" && icon.trim() !== "" && !busy;
  const hasImage = icon.startsWith("data:image/");

  return (
    <div className="efeitos-novo" data-testid="efeitos-novo">
      <div className="efeitos-campo">
        <span className="efeitos-rotulo">{t("effects.newEffect.icon")}</span>
        <div className="efeitos-linha">
          <div className="efeitos-grande" aria-hidden="true">
            <EffectIcon icon={icon} />
          </div>
          <div
            className="efeitos-icones"
            role="group"
            aria-label={t("effects.newEffect.suggestedIcons")}
          >
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className={s === icon ? "ativo" : ""}
                aria-pressed={s === icon}
                onClick={() => setIcon(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="efeitos-linha">
          {hasImage ? (
            <button
              type="button"
              className="efeitos-botao"
              data-testid="efeito-icone-imagem"
              onClick={() => setIcon("🔊")}
            >
              {t("effects.newEffect.removeImage")}
            </button>
          ) : (
            <input
              className="efeitos-texto-campo"
              aria-label={t("effects.newEffect.otherEmoji")}
              placeholder={t("effects.newEffect.otherEmojiPlaceholder")}
              data-testid="efeito-icone"
              value={icon}
              maxLength={8}
              onChange={(e) => setIcon(e.target.value)}
            />
          )}
          <label className="efeitos-botao">
            {t("effects.newEffect.useImage")}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              data-testid="efeito-icone-arquivo"
              onChange={(e) => {
                void chooseImage(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      <label className="efeitos-campo">
        <span className="efeitos-rotulo">{t("effects.newEffect.name")}</span>
        <input
          className="efeitos-texto-campo"
          placeholder={t("effects.newEffect.namePlaceholder")}
          data-testid="efeito-texto"
          value={text}
          maxLength={40}
          onChange={(e) => setText(e.target.value)}
        />
      </label>

      <div className="efeitos-campo">
        <span className="efeitos-rotulo">
          {t("effects.newEffect.sound", { segundos: MAX_DURATION_S })}
        </span>
        <div className="efeitos-linha">
          {recording ? (
            <button
              type="button"
              className="efeitos-botao recording"
              data-testid="efeito-parar"
              onClick={() => void finish(recording)}
            >
              {t("effects.newEffect.stop", { segundos: remaining })}
            </button>
          ) : (
            <button
              type="button"
              className="efeitos-botao"
              data-testid="efeito-gravar"
              onClick={() => void record()}
            >
              {t("effects.newEffect.record")}
            </button>
          )}
          <label className="efeitos-botao">
            {t("effects.newEffect.upload")}
            <input
              type="file"
              accept="audio/*"
              hidden
              data-testid="efeito-arquivo"
              onChange={(e) => {
                void chooseFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {buffer && clip && (
          <>
            <ClipEditor
              buffer={buffer}
              clip={clip}
              onChange={(newItem) => {
                stop.current?.();
                setClip(newItem);
              }}
            />
            <div className="efeitos-linha efeitos-clip-info">
              <span data-testid="clip-duration">
                {t("effects.newEffect.segment", {
                  inicio: clip.start.toFixed(1),
                  fim: clip.end.toFixed(1),
                  duracao: (clip.end - clip.start).toFixed(1),
                  maximo: MAX_DURATION_S,
                })}
              </span>
            </div>
            <div className="efeitos-linha">
              <button
                type="button"
                className="efeitos-botao"
                data-testid="efeito-listen"
                onClick={listen}
              >
                {listening
                  ? t("effects.newEffect.stopListen")
                  : t("effects.newEffect.listen")}
              </button>
              <button
                type="button"
                className="efeitos-botao"
                data-testid="efeito-resetar"
                onClick={forgetAudio}
              >
                {t("effects.newEffect.chooseOther")}
              </button>
            </div>
          </>
        )}
      </div>

      {error && (
        <p className="efeitos-erro" role="alert">
          {error}
        </p>
      )}

      <button
        type="button"
        className="efeitos-botao principal efeitos-salvar"
        disabled={!ready}
        data-testid="efeito-salvar"
        onClick={() => void save()}
      >
        {busy
          ? t("effects.newEffect.saving")
          : t("effects.newEffect.save")}
      </button>
    </div>
  );
}

export function EffectsPanel({ anchor, onClose }: Props) {
  const { t } = useTranslation();
  const open = Boolean(anchor);
  const [creating, setCreating] = useState(false);
  const effects = useEffects((e) => e.list);
  const room = useCall((e) => e.room);
  // Creating effect requires role permission in server mode; on site, everyone creates.
  const mode = useCall((e) => e.mode);
  const profile = useCall((e) => e.profile);
  const canAdd =
    mode === "local" ||
    Boolean(profile?.owner) ||
    Boolean(profile?.permissions?.includes("adicionar_efeitos"));
  const deafened = useAudio((e) => e.deafened);
  const volume = useAudio((e) => e.effectsVolume);
  const setVolume = useAudio((e) => e.setEffectsVolume);
  // New screen or more items change height: panel is repositioned.
  const { panel, style } = useFloatingPanel<HTMLElement>(
    anchor,
    onClose,
    `${creating}-${effects.length}`,
  );

  useEffect(() => {
    if (!open) return setCreating(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <section
      ref={panel}
      className="floating-panel efeitos-panel"
      role="dialog"
      aria-label={t("effects.panelAria")}
      style={style}
      data-testid="painel-de-efeitos"
    >
      <div className="efeitos-topo">
        {creating ? (
          <button
            type="button"
            className="efeitos-botao"
            data-testid="efeito-voltar"
            onClick={() => setCreating(false)}
          >
            {t("effects.back")}
          </button>
        ) : (
          <h3>{t("effects.title")}</h3>
        )}
        {creating ? (
          <h3>{t("effects.newTitle")}</h3>
        ) : canAdd ? (
          <button
            type="button"
            className="efeitos-botao"
            data-testid="efeito-novo"
            onClick={() => setCreating(true)}
          >
            {t("effects.new")}
          </button>
        ) : (
          <span className="efeitos-sem-permissao" data-testid="efeito-sem-permissao">
            {t("effects.noPermission")}
          </span>
        )}
      </div>

      {creating && canAdd ? (
        <NewEffect onBack={() => setCreating(false)} />
      ) : effects.length === 0 ? (
        <p className="panel-note">
          {canAdd
            ? t("effects.emptyCanCreate")
            : t("effects.emptyAsk")}
        </p>
      ) : (
        <>
          <div className="efeitos-grade" data-testid="efeitos-grade">
            {effects.map((effect) => (
              <div key={effect.id} className="efeito">
                <button
                  type="button"
                  className="efeito-tocar"
                  title={t("effects.playTitle", {
                    nome: effect.texto,
                    autor: effect.autor,
                  })}
                  disabled={!room || deafened}
                  data-testid={`efeito-${effect.id}`}
                  onClick={() => playEffect(effect.id)}
                >
                  <EffectIcon
                    icon={effect.icone}
                    className="efeito-icone"
                  />
                  <span className="efeito-texto">{effect.texto}</span>
                </button>
                <button
                  type="button"
                  className="efeito-remover"
                  title={t("effects.removeTitle", { nome: effect.texto })}
                  aria-label={t("effects.removeTitle", {
                    nome: effect.texto,
                  })}
                  data-testid={`remover-efeito-${effect.id}`}
                  onClick={() => {
                    if (
                      window.confirm(
                        t("effects.removeConfirm", { nome: effect.texto }),
                      )
                    )
                      removeEffect(effect.id);
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          {deafened ? (
            <p className="panel-note" data-testid="efeitos-surdo">
              {t("effects.deaf")}
            </p>
          ) : (
            !room && (
              <p className="panel-note">{t("effects.joinRoom")}</p>
            )
          )}
        </>
      )}

      <label className="panel-slider efeitos-volume">
        <span>
          {t("effects.volume")}{" "}
          <b data-testid="valor-volume-efeitos">{Math.round(volume * 100)}%</b>
        </span>
        <input
          type="range"
          min={0}
          max={200}
          step={5}
          value={Math.round(volume * 100)}
          aria-label={t("effects.volumeAria")}
          data-testid="volume-efeitos"
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
        />
        <small className="panel-note">{t("effects.volumeHint")}</small>
      </label>
    </section>
  );
}
