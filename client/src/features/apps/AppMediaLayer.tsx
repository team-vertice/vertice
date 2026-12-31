// Parent-side media player for sandboxed apps that hold the `media.youtube`
// permission. The app sends high-level commands through its private
// MessagePort; the parent owns the network access and the official YouTube
// IFrame player. The wrapper can go fullscreen while keeping the action notice
// visible above the player.
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";

export interface MediaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MediaPreferences {
  volume: number;
  muted: boolean;
  language: string;
  captionsEnabled: boolean;
  captionLanguage: string;
}

export interface MediaCaptionTrack {
  code: string;
  name: string;
  auto: boolean;
}

export type MediaProvider = "none" | "youtube";

export interface AppMediaState {
  provider: MediaProvider;
  ready: boolean;
  loading: boolean;
  videoId: string | null;
  playing: boolean;
  buffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  language: string;
  captionsEnabled: boolean;
  captionLanguage: string;
  captions: MediaCaptionTrack[];
  title: string;
  author: string;
  error: string | null;
}

export interface AppMediaCommand {
  action?: unknown;
  [key: string]: unknown;
}

export type AppMediaEvent =
  | { type: "ended" }
  | { type: "user-control"; action: "play" | "pause" | "seek"; time?: number };

export type AppMediaMessage =
  | { type: "vertice-app:media-state"; state: AppMediaState }
  | { type: "vertice-app:media-event"; event: AppMediaEvent };

export interface AppMediaLayerHandle {
  command: (command: AppMediaCommand) => void;
}

interface Props {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  onMessage: (message: AppMediaMessage) => void;
}

interface PendingLoad {
  videoId: string;
  start: number;
  playing: boolean;
}

const DEFAULT_PREFERENCES: MediaPreferences = {
  volume: 100,
  muted: false,
  language: "pt-BR",
  captionsEnabled: false,
  captionLanguage: "",
};

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

function parseVideoId(value: unknown): string | null {
  const clean = String(value ?? "").trim();
  if (!clean || clean.length > 2048) return null;
  if (VIDEO_ID.test(clean)) return clean;
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(clean) ? clean : `https://${clean}`,
    );
    const host = url.hostname.toLowerCase().replace(/^(?:www|m|music)\./, "");
    let id = "";
    if (host === "youtu.be") {
      id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    } else if (
      host === "youtube.com" ||
      host === "youtube-nocookie.com" ||
      host.endsWith(".youtube.com")
    ) {
      if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
      else {
        const match = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(
          url.pathname,
        );
        id = match?.[1] ?? "";
      }
    }
    return VIDEO_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

function initialState(preferences: MediaPreferences): AppMediaState {
  return {
    provider: "none",
    ready: false,
    loading: false,
    videoId: null,
    playing: false,
    buffering: false,
    currentTime: 0,
    duration: 0,
    volume: preferences.volume,
    muted: preferences.muted,
    language: preferences.language,
    captionsEnabled: preferences.captionsEnabled,
    captionLanguage: preferences.captionLanguage,
    captions: [],
    title: "",
    author: "",
    error: null,
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function normalizeLanguage(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "pt-BR";
  const lower = raw.toLowerCase();
  if (lower.startsWith("pt")) return "pt-BR";
  if (lower.startsWith("es")) return "es";
  if (lower.startsWith("en")) return "en";
  return raw.slice(0, 24);
}

function baseLanguage(value: string): string {
  return value.split("-")[0] || "pt";
}

function normalizePreferences(input: unknown): MediaPreferences {
  const data =
    input && typeof input === "object"
      ? (input as Record<string, unknown>)
      : {};
  return {
    volume: Math.round(
      clampNumber(data.volume, 0, 100, DEFAULT_PREFERENCES.volume),
    ),
    muted: Boolean(data.muted),
    language: normalizeLanguage(data.language ?? DEFAULT_PREFERENCES.language),
    captionsEnabled: Boolean(data.captionsEnabled),
    captionLanguage: String(data.captionLanguage ?? "").trim().slice(0, 32),
  };
}

interface YouTubeApi {
  Player: new (
    target: HTMLElement | string,
    options: Record<string, unknown>,
  ) => YouTubePlayer;
}

interface YouTubePlayer {
  destroy?: () => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  cueVideoById?: (
    options:
      | { videoId: string; startSeconds?: number }
      | string,
    startSeconds?: number,
  ) => void;
  mute?: () => void;
  unMute?: () => void;
  setVolume?: (volume: number) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  getVideoData?: () => { title?: string; author?: string; video_id?: string };
  loadModule?: (module: string) => void;
  getOption?: (
    module: string,
    option: string,
    callback?: (value: unknown) => void,
  ) => unknown;
  setOption?: (module: string, option: string, value: unknown) => void;
  setPlaybackRate?: (rate: number) => void;
  getPlaybackRate?: () => number;
}

const youtubeApiPromises = new WeakMap<Window, Promise<YouTubeApi>>();

export function loadYouTubeIframeApi(
  targetDocument?: Document,
): Promise<YouTubeApi> {
  const doc =
    targetDocument ?? (typeof document !== "undefined" ? document : null);
  const scope = (doc?.defaultView ??
    (typeof window !== "undefined" ? window : null)) as
    | (Window & {
        YT?: YouTubeApi;
        onYouTubeIframeAPIReady?: () => void;
      })
    | null;
  if (!doc || !scope) return Promise.reject(new Error("youtube-unavailable"));
  if (scope.YT?.Player) return Promise.resolve(scope.YT);
  const pending = youtubeApiPromises.get(scope);
  if (pending) return pending;
  const promise = new Promise<YouTubeApi>((resolve, reject) => {
    const previous = scope.onYouTubeIframeAPIReady;
    const finish = () => {
      if (scope.YT?.Player) resolve(scope.YT);
      else {
        youtubeApiPromises.delete(scope);
        reject(new Error("youtube-unavailable"));
      }
    };
    scope.onYouTubeIframeAPIReady = () => {
      try {
        previous?.();
      } catch {
        /* keep loading */
      }
      finish();
    };
    const existing = doc.querySelector<HTMLScriptElement>(
      "script[data-vertice-youtube-api]",
    );
    if (!existing) {
      const script = doc.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.dataset.verticeYoutubeApi = "1";
      script.onerror = () => {
        youtubeApiPromises.delete(scope);
        reject(new Error("youtube-unavailable"));
      };
      doc.head.appendChild(script);
    }
  });
  youtubeApiPromises.set(scope, promise);
  return promise;
}

export const AppMediaLayer = forwardRef<AppMediaLayerHandle, Props>(
  function AppMediaLayer({ iframeRef, onMessage }, ref) {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const hostRef = useRef<HTMLDivElement>(null);
    const noticeRef = useRef<HTMLDivElement>(null);
    const [layout, setLayout] = useState<MediaRect | null>(null);
    const [, setViewportTick] = useState(0);
    const [blocked, setBlocked] = useState(false);
    const [loading, setLoading] = useState(false);
    const [videoFullscreen, setVideoFullscreen] = useState(false);
    const [readOnly, setReadOnly] = useState(false);
    const [notice, setNotice] = useState("");

    const mountedRef = useRef(true);
    const sendRef = useRef(onMessage);
    sendRef.current = onMessage;
    const preferencesRef = useRef<MediaPreferences>({ ...DEFAULT_PREFERENCES });
    const stateRef = useRef<AppMediaState>(initialState(preferencesRef.current));
    const playerRef = useRef<YouTubePlayer | null>(null);
    const pendingRef = useRef<PendingLoad | null>(null);
    const startSettlingRef = useRef<number | null>(null);
    const startSettlingSinceRef = useRef(0);
    const playbackRateRef = useRef(1);
    const desiredPlayingRef = useRef(false);
    const hasPlayedRef = useRef(false);
    const tokenRef = useRef(0);
    const pollRef = useRef<number | null>(null);
    const blockedTimerRef = useRef<number | null>(null);
    const captionsTimerRef = useRef<number | null>(null);
    const noticeTimerRef = useRef<number | null>(null);
    const suppressSeekUntilRef = useRef(0);
    const ignoreUserControlUntilRef = useRef(0);
    const lastTimeRef = useRef(0);
    const lastSampleAtRef = useRef(0);
    const captionsLoadedRef = useRef(false);

    const safeSetBlocked = (value: boolean) => {
      if (mountedRef.current) setBlocked(value);
    };
    const safeSetLoading = (value: boolean) => {
      if (mountedRef.current) setLoading(value);
    };

    function emitState() {
      if (!mountedRef.current) return;
      sendRef.current({
        type: "vertice-app:media-state",
        state: { ...stateRef.current },
      });
    }

    function emitEvent(event: AppMediaEvent) {
      if (!mountedRef.current) return;
      sendRef.current({ type: "vertice-app:media-event", event });
    }

    function patchState(patch: Partial<AppMediaState>, emit = true) {
      stateRef.current = { ...stateRef.current, ...patch };
      if (patch.loading !== undefined) safeSetLoading(Boolean(patch.loading));
      if (emit) emitState();
    }

    function clearPlayerTimers() {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      if (blockedTimerRef.current !== null) {
        window.clearTimeout(blockedTimerRef.current);
        blockedTimerRef.current = null;
      }
      if (captionsTimerRef.current !== null) {
        window.clearTimeout(captionsTimerRef.current);
        captionsTimerRef.current = null;
      }
    }

    function destroyPlayer() {
      clearPlayerTimers();
      if (playerRef.current) {
        const player = playerRef.current;
        playerRef.current = null;
        try {
          player.destroy?.();
        } catch {
          /* already gone */
        }
      }
      const host = hostRef.current;
      if (host) host.replaceChildren();
      hasPlayedRef.current = false;
      captionsLoadedRef.current = false;
      startSettlingRef.current = null;
      safeSetBlocked(false);
    }

    function showNotice(text: string) {
      if (!mountedRef.current) return;
      setNotice(text);
      if (noticeTimerRef.current !== null)
        window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => {
        noticeTimerRef.current = null;
        if (mountedRef.current) setNotice("");
      }, 4200);
    }

    function chooseCaptionTrack() {
      const prefs = preferencesRef.current;
      const desired = (prefs.captionLanguage || prefs.language).toLowerCase();
      const tracks = stateRef.current.captions;
      return (
        tracks.find((track) => track.code.toLowerCase() === desired) ??
        tracks.find((track) =>
          track.code.toLowerCase().startsWith(baseLanguage(desired)),
        ) ??
        tracks[0] ??
        null
      );
    }

    function applyCaptions() {
      const player = playerRef.current;
      if (!player) return;
      const prefs = preferencesRef.current;
      try {
        if (!prefs.captionsEnabled) {
          player.setOption?.("captions", "track", {});
          return;
        }
        const match = chooseCaptionTrack();
        player.setOption?.("captions", "track", {
          languageCode: match?.code ?? baseLanguage(prefs.language),
        });
      } catch {
        /* captions module unavailable */
      }
    }

    function applyPlaybackRate(player?: YouTubePlayer | null) {
      const target = player ?? playerRef.current;
      if (!target) return;
      try {
        target.setPlaybackRate?.(playbackRateRef.current);
      } catch {
        /* not ready */
      }
    }

    function applyPreferencesToPlayer() {
      const player = playerRef.current;
      if (!player) return;
      const prefs = preferencesRef.current;
      try {
        player.setVolume?.(prefs.volume);
        if (prefs.muted) player.mute?.();
        else player.unMute?.();
      } catch {
        /* not ready */
      }
      applyCaptions();
      applyPlaybackRate(player);
    }

    function readCaptions() {
      const player = playerRef.current;
      if (!player) return;
      const applyTracks = (raw: unknown) => {
        if (!Array.isArray(raw)) return;
        const tracks: MediaCaptionTrack[] = [];
        for (const item of raw) {
          if (!item || typeof item !== "object") continue;
          const data = item as Record<string, unknown>;
          const code = String(data.languageCode ?? data.code ?? "").trim();
          if (!code) continue;
          if (tracks.some((track) => track.code === code)) continue;
          tracks.push({
            code,
            name: String(data.displayName ?? data.name ?? code).trim() || code,
            auto: false,
          });
        }
        if (!tracks.length) return;
        captionsLoadedRef.current = true;
        patchState({ captions: tracks }, false);
        emitState();
        applyCaptions();
      };
      try {
        const value = player.getOption?.("captions", "tracklist");
        if (Array.isArray(value)) applyTracks(value);
      } catch {
        /* ignore */
      }
      try {
        player.getOption?.("captions", "tracklist", applyTracks);
      } catch {
        /* ignore */
      }
    }

    function markBlockedIfNeeded(token: number, expectedPlaying: boolean) {
      if (!expectedPlaying) return;
      if (blockedTimerRef.current !== null)
        window.clearTimeout(blockedTimerRef.current);
      blockedTimerRef.current = window.setTimeout(() => {
        blockedTimerRef.current = null;
        if (token !== tokenRef.current) return;
        if (!playerRef.current) return;
        try {
          if (playerRef.current.getPlayerState?.() !== 1) safeSetBlocked(true);
        } catch {
          /* ignore */
        }
      }, 1400);
    }

    function detectUserSeek(
      currentTime: number,
      previousPlaying: boolean,
    ): boolean {
      if (!stateRef.current.ready || !stateRef.current.videoId) return false;
      const now = performance.now();
      if (now <= suppressSeekUntilRef.current) return false;
      if (lastSampleAtRef.current <= 0) return false;
      if (startSettlingRef.current !== null) {
        const settling = startSettlingRef.current;
        const elapsed = now - startSettlingSinceRef.current;
        if ((settling > 2 && currentTime <= 1) || elapsed > 3000) {
          startSettlingRef.current = null;
        }
        return false;
      }
      const dt = Math.max(0, (now - lastSampleAtRef.current) / 1000);
      const expectedDelta = previousPlaying ? dt : 0;
      const actualDelta = currentTime - lastTimeRef.current;
      if (Math.abs(actualDelta - expectedDelta) <= 2) return false;
      suppressSeekUntilRef.current = now + 1200;
      emitEvent({
        type: "user-control",
        action: "seek",
        time: Math.max(0, currentTime),
      });
      return true;
    }

    function samplePlayer() {
      const player = playerRef.current;
      if (!player) return;
      let currentTime = stateRef.current.currentTime;
      let duration = stateRef.current.duration;
      let status = -1;
      let meta: { title?: string; author?: string } | undefined;
      try {
        currentTime = Number(player.getCurrentTime?.() ?? currentTime);
        duration = Number(player.getDuration?.() ?? duration);
        status = Number(player.getPlayerState?.() ?? -1);
        meta = player.getVideoData?.();
      } catch {
        return;
      }
      if (!Number.isFinite(currentTime)) currentTime = stateRef.current.currentTime;
      if (!Number.isFinite(duration) || duration < 0) duration = 0;
      const playing = status === 1;
      const buffering = status === 3;
      const now = performance.now();
      if (status !== -1 && status !== 5) {
        detectUserSeek(currentTime, stateRef.current.playing);
      }
      lastTimeRef.current = currentTime;
      lastSampleAtRef.current = now;
      patchState(
        {
          ready: true,
          loading: false,
          playing,
          buffering,
          currentTime,
          duration: duration > 0 ? duration : stateRef.current.duration,
          ...(meta?.title
            ? {
                title: meta.title,
                author: meta.author || stateRef.current.author,
              }
            : {}),
        },
        false,
      );
      emitState();
    }

    function startPolling() {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(samplePlayer, 500);
    }

    function mountYouTube(
      videoId: string,
      pending: PendingLoad,
      token: number,
    ) {
      if (token !== tokenRef.current) return;
      destroyPlayer();
      playbackRateRef.current = 1;
      pendingRef.current = pending;
      desiredPlayingRef.current = pending.playing;
      suppressSeekUntilRef.current = performance.now() + 1500;
      ignoreUserControlUntilRef.current = performance.now() + 2000;
      lastSampleAtRef.current = 0;
      lastTimeRef.current = pending.start;
      const preferences = preferencesRef.current;
      patchState(
        {
          provider: "youtube",
          ready: false,
          loading: true,
          videoId,
          playing: pending.playing,
          buffering: false,
          currentTime: pending.start,
          duration: 0,
          title: "",
          author: "",
          captions: [],
          error: null,
        },
        true,
      );

      const host = hostRef.current;
      if (!host) return;
      const hostDoc = host.ownerDocument;
      const target = hostDoc.createElement("div");
      target.className = "app-media-layer__yt";
      host.replaceChildren(target);

      loadYouTubeIframeApi(hostDoc)
        .then((YT) => {
          if (token !== tokenRef.current) return;
          if (!target.isConnected) return;
          let startApplied = pending.start <= 0;
          const applyStart = (player: YouTubePlayer) => {
            if (startApplied) return;
            startApplied = true;
            const start = clampNumber(pending.start, 0, 1e9, 0);
            if (start > 0) {
              startSettlingRef.current = start;
              startSettlingSinceRef.current = performance.now();
            }
            suppressSeekUntilRef.current = performance.now() + 1500;
            lastTimeRef.current = start;
            lastSampleAtRef.current = performance.now();
            if (pendingRef.current?.playing) {
              if (start > 0) {
                try {
                  player.seekTo?.(start, true);
                } catch {
                  /* ignore */
                }
              }
              return;
            }
            // Paused entry: cue at the saved position instead of seeking a
            // cued video (some players start playing on an early seekTo).
            if (start > 0) {
              try {
                player.cueVideoById?.({ videoId, startSeconds: start });
              } catch {
                try {
                  player.cueVideoById?.(videoId, start);
                } catch {
                  /* ignore */
                }
              }
              try {
                player.pauseVideo?.();
              } catch {
                /* ignore */
              }
            }
          };
          const player = new YT.Player(target, {
            width: "100%",
            height: "100%",
            videoId,
            host: "https://www.youtube-nocookie.com",
            playerVars: {
              autoplay: 0,
              controls: 1,
              rel: 0,
              modestbranding: 1,
              iv_load_policy: 3,
              playsinline: 1,
              fs: 1,
              enablejsapi: 1,
              cc_load_policy: 0,
              hl: preferences.language,
              cc_lang_pref: baseLanguage(preferences.language),
              origin:
                hostDoc.defaultView?.location.origin ?? window.location.origin,
            },
            events: {
              onReady: () => {
                if (token !== tokenRef.current) return;
                stateRef.current = {
                  ...stateRef.current,
                  ready: true,
                  loading: false,
                };
                safeSetLoading(false);
                applyPreferencesToPlayer();
                try {
                  const current = player.getVideoData?.();
                  if (current?.title)
                    patchState(
                      {
                        title: current.title,
                        author: current.author || "",
                        duration:
                          Number(player.getDuration?.() ?? 0) || 0,
                      },
                      false,
                    );
                } catch {
                  /* ignore */
                }
                try {
                  player.loadModule?.("captions");
                } catch {
                  /* captions optional */
                }
                captionsTimerRef.current = window.setTimeout(() => {
                  captionsTimerRef.current = null;
                  if (token !== tokenRef.current) return;
                  readCaptions();
                }, 800);
                applyStart(player);
                ignoreUserControlUntilRef.current =
                  performance.now() + 1000;
                const wantsPlay =
                  pendingRef.current?.playing ?? pending.playing;
                if (wantsPlay) {
                  suppressSeekUntilRef.current =
                    performance.now() + 1000;
                  try {
                    player.playVideo?.();
                  } catch {
                    /* ignore */
                  }
                  markBlockedIfNeeded(token, true);
                }
                lastSampleAtRef.current = performance.now();
                lastTimeRef.current =
                  Number(player.getCurrentTime?.() ?? pending.start) ||
                  pending.start;
                emitState();
              },
              onStateChange: (event: { data?: number }) => {
                if (token !== tokenRef.current) return;
                const status = Number(event?.data ?? -1);
                let currentTime = stateRef.current.currentTime;
                let duration = stateRef.current.duration;
                let meta: { title?: string; author?: string } | undefined;
                try {
                  currentTime = Number(
                    player.getCurrentTime?.() ?? currentTime,
                  );
                  duration = Number(player.getDuration?.() ?? duration);
                  meta = player.getVideoData?.();
                } catch {
                  /* ignore */
                }
                let playing = status === 1;
                const ended = status === 0;
                const now = performance.now();
                const ignoringUserControl =
                  now < ignoreUserControlUntilRef.current;
                if (
                  !ignoringUserControl &&
                  !ended &&
                  status !== -1 &&
                  status !== 5 &&
                  Number.isFinite(currentTime)
                ) {
                  detectUserSeek(currentTime, stateRef.current.playing);
                }
                if (status === 1) {
                  hasPlayedRef.current = true;
                  safeSetBlocked(false);
                  if (blockedTimerRef.current !== null) {
                    window.clearTimeout(blockedTimerRef.current);
                    blockedTimerRef.current = null;
                  }
                  if (!desiredPlayingRef.current) {
                    if (ignoringUserControl) {
                      // Entering the app or applying shared state must never
                      // start playback when the room was not already playing.
                      try {
                        player.pauseVideo?.();
                      } catch {
                        /* ignore */
                      }
                      playing = false;
                    } else {
                      desiredPlayingRef.current = true;
                      emitEvent({ type: "user-control", action: "play" });
                    }
                  }
                } else if (status === 2) {
                  if (desiredPlayingRef.current) {
                    if (ignoringUserControl) {
                      // A programmatic seek can briefly report paused while
                      // playback should continue; resume instead of treating
                      // it as a user pause.
                      try {
                        player.playVideo?.();
                      } catch {
                        /* ignore */
                      }
                      playing = true;
                    } else {
                      desiredPlayingRef.current = false;
                      emitEvent({ type: "user-control", action: "pause" });
                    }
                  }
                } else if (ended) {
                  desiredPlayingRef.current = false;
                } else if (status === 5 || status === -1) {
                  applyStart(player);
                }
                patchState(
                  {
                    ready: true,
                    loading: false,
                    playing,
                    buffering: status === 3,
                    currentTime:
                      Number.isFinite(currentTime) && currentTime > 0
                        ? currentTime
                        : stateRef.current.currentTime,
                    duration:
                      Number.isFinite(duration) && duration > 0
                        ? duration
                        : stateRef.current.duration,
                    ...(meta?.title
                      ? { title: meta.title, author: meta.author || "" }
                      : {}),
                  },
                  false,
                );
                lastTimeRef.current =
                  Number.isFinite(currentTime) ? currentTime : lastTimeRef.current;
                lastSampleAtRef.current = now;
                emitState();
                if (ended) emitEvent({ type: "ended" });
                if (
                  status === 1 &&
                  !captionsLoadedRef.current &&
                  !stateRef.current.captions.length
                ) {
                  try {
                    player.loadModule?.("captions");
                  } catch {
                    /* ignore */
                  }
                  if (captionsTimerRef.current === null) {
                    captionsTimerRef.current = window.setTimeout(() => {
                      captionsTimerRef.current = null;
                      if (token === tokenRef.current) readCaptions();
                    }, 700);
                  }
                }
              },
              onError: (event: { data?: number }) => {
                if (token !== tokenRef.current) return;
                const code = Number(event?.data ?? 0);
                const key =
                  code === 100 || code === 101 || code === 150
                    ? "youtube-unavailable"
                    : "youtube-error";
                patchState({
                  loading: false,
                  ready: false,
                  playing: false,
                  error: key,
                });
              },
            },
          });
          playerRef.current = player;
          const frame = hostRef.current?.querySelector<HTMLIFrameElement>("iframe");
          if (frame) {
            frame.setAttribute("allowfullscreen", "");
            frame.setAttribute(
              "allow",
              "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen",
            );
          }
          startPolling();
        })
        .catch(() => {
          if (token !== tokenRef.current) return;
          patchState({
            loading: false,
            ready: false,
            error: "youtube-unavailable",
          });
        });
    }

    function loadVideo(command: AppMediaCommand) {
      const videoId = parseVideoId(command.videoId ?? command.url);
      if (!videoId) {
        patchState({ error: "invalid-video" });
        return;
      }
      const start = clampNumber(
        command.start ?? command.startSeconds,
        0,
        1e9,
        0,
      );
      const playing = Boolean(command.playing);
      const pending: PendingLoad = { videoId, start, playing };
      if (
        stateRef.current.videoId === videoId &&
        !stateRef.current.error &&
        (playerRef.current || pendingRef.current)
      ) {
        seekVideo(start);
        if (playing) playVideo();
        else pauseVideo();
        return;
      }
      const token = ++tokenRef.current;
      pendingRef.current = pending;
      desiredPlayingRef.current = playing;
      destroyPlayer();
      mountYouTube(videoId, pending, token);
    }

    function playVideo() {
      if (!pendingRef.current && !playerRef.current) return;
      if (pendingRef.current) pendingRef.current.playing = true;
      desiredPlayingRef.current = true;
      patchState({ playing: true }, false);
      if (
        playerRef.current &&
        stateRef.current.ready &&
        !stateRef.current.loading
      ) {
        try {
          playerRef.current.playVideo?.();
          markBlockedIfNeeded(tokenRef.current, true);
        } catch {
          safeSetBlocked(true);
        }
      }
      emitState();
    }

    function pauseVideo() {
      if (!pendingRef.current && !playerRef.current) return;
      if (pendingRef.current) pendingRef.current.playing = false;
      desiredPlayingRef.current = false;
      if (
        playerRef.current &&
        stateRef.current.ready &&
        !stateRef.current.loading
      ) {
        try {
          playerRef.current.pauseVideo?.();
        } catch {
          /* ignore */
        }
      }
      safeSetBlocked(false);
      patchState({ playing: false, buffering: false });
    }

    function seekVideo(rawTime: unknown) {
      const time = clampNumber(rawTime, 0, 1e9, 0);
      if (pendingRef.current) pendingRef.current.start = time;
      startSettlingRef.current = null;
      const now = performance.now();
      suppressSeekUntilRef.current = Math.max(
        suppressSeekUntilRef.current,
        now + 1500,
      );
      lastTimeRef.current = time;
      lastSampleAtRef.current = now;
      if (
        playerRef.current &&
        stateRef.current.ready &&
        !stateRef.current.loading
      ) {
        const videoId = stateRef.current.videoId;
        if (desiredPlayingRef.current) {
          try {
            playerRef.current.seekTo?.(time, true);
          } catch {
            /* ignore */
          }
        } else if (videoId) {
          if (!hasPlayedRef.current) {
            // A never-started (cued) player may start playing on seekTo; cue
            // at the requested position only when it is not zero.
            if (time > 0) {
              try {
                playerRef.current.cueVideoById?.({ videoId, startSeconds: time });
              } catch {
                try {
                  playerRef.current.seekTo?.(time, false);
                } catch {
                  /* ignore */
                }
              }
              try {
                playerRef.current.pauseVideo?.();
              } catch {
                /* ignore */
              }
            }
          } else {
            try {
              playerRef.current.seekTo?.(time, false);
            } catch {
              /* ignore */
            }
          }
        }
      }
      patchState({ currentTime: time }, false);
      emitState();
    }

    function applyPreferencesCommand(raw: unknown) {
      const next = normalizePreferences(raw);
      const previous = preferencesRef.current;
      const languageChanged = previous.language !== next.language;
      preferencesRef.current = next;
      patchState(
        {
          volume: next.volume,
          muted: next.muted,
          language: next.language,
          captionsEnabled: next.captionsEnabled,
          captionLanguage: next.captionLanguage,
        },
        false,
      );
      if (
        languageChanged &&
        stateRef.current.videoId &&
        (playerRef.current || pendingRef.current)
      ) {
        const videoId = stateRef.current.videoId;
        let time = stateRef.current.currentTime;
        let playing = desiredPlayingRef.current;
        if (playerRef.current && stateRef.current.ready) {
          try {
            time = Number(
              playerRef.current.getCurrentTime?.() ?? time,
            );
            if (Number.isFinite(time) === false) time = stateRef.current.currentTime;
            const status = Number(playerRef.current.getPlayerState?.() ?? -1);
            playing = status === 1 || desiredPlayingRef.current;
          } catch {
            /* keep */
          }
        } else if (pendingRef.current) {
          playing = pendingRef.current.playing;
        }
        const pending: PendingLoad = { videoId, start: time, playing };
        const token = ++tokenRef.current;
        pendingRef.current = pending;
        desiredPlayingRef.current = playing;
        destroyPlayer();
        mountYouTube(videoId, pending, token);
        return;
      }
      applyPreferencesToPlayer();
      emitState();
    }

    function command(command: AppMediaCommand) {
      if (!command || typeof command !== "object") return;
      const action = String(command.action ?? "");
      switch (action) {
        case "layout": {
          const raw = command.rect;
          if (!raw || typeof raw !== "object") {
            setLayout(null);
            return;
          }
          const rect = raw as Record<string, unknown>;
          const width = Number(rect.width);
          const height = Number(rect.height);
          if (
            !Number.isFinite(width) ||
            !Number.isFinite(height) ||
            width < 1 ||
            height < 1
          ) {
            setLayout(null);
            return;
          }
          setLayout({
            x: Number(rect.x) || 0,
            y: Number(rect.y) || 0,
            width,
            height,
          });
          return;
        }
        case "set-prefs":
          applyPreferencesCommand(command.prefs ?? command);
          return;
        case "load":
          loadVideo(command);
          return;
        case "play":
          playVideo();
          return;
        case "pause":
          pauseVideo();
          return;
        case "seek":
          seekVideo(command.time ?? command.position ?? command.seconds);
          return;
        case "set-volume":
          applyPreferencesCommand({
            ...preferencesRef.current,
            volume: command.volume,
          });
          return;
        case "set-muted":
          applyPreferencesCommand({
            ...preferencesRef.current,
            muted: Boolean(command.muted),
          });
          return;
        case "set-readonly":
          setReadOnly(Boolean(command.readonly));
          return;
        case "set-rate": {
          const rate = clampNumber(command.rate, 0.25, 2, 1);
          playbackRateRef.current = rate;
          applyPlaybackRate();
          return;
        }
        case "notice":
          showNotice(String(command.text ?? "").trim().slice(0, 300));
          return;
        case "unload":
          tokenRef.current += 1;
          pendingRef.current = null;
          desiredPlayingRef.current = false;
          destroyPlayer();
          patchState(
            {
              ...initialState(preferencesRef.current),
              provider: "none",
            },
            true,
          );
          return;
        default:
          return;
      }
    }

    useImperativeHandle(ref, () => ({ command }));

    const updateFullscreenState = useCallback(() => {
      if (!mountedRef.current) return;
      const host = hostRef.current;
      const fullscreenElement =
        host?.ownerDocument.fullscreenElement ?? document.fullscreenElement;
      setVideoFullscreen(
        Boolean(
          fullscreenElement &&
            host &&
            (fullscreenElement === host ||
              host.contains(fullscreenElement)),
        ),
      );
    }, []);

    useEffect(() => {
      mountedRef.current = true;
      const bump = () => {
        if (mountedRef.current) setViewportTick((value) => value + 1);
      };
      const doc = iframeRef.current?.ownerDocument ?? document;
      const win = doc.defaultView ?? window;
      win.addEventListener("resize", bump);
      win.addEventListener("scroll", bump, true);
      doc.addEventListener("fullscreenchange", updateFullscreenState);
      let observer: ResizeObserver | null = null;
      const frame = iframeRef.current;
      const ResizeObserverCtor =
        (win as Window & { ResizeObserver?: typeof ResizeObserver })
          .ResizeObserver ??
        (typeof ResizeObserver !== "undefined" ? ResizeObserver : undefined);
      if (typeof ResizeObserverCtor === "function" && frame) {
        observer = new ResizeObserverCtor(bump);
        observer.observe(frame);
        if (frame.parentElement) observer.observe(frame.parentElement);
      }
      return () => {
        mountedRef.current = false;
        win.removeEventListener("resize", bump);
        win.removeEventListener("scroll", bump, true);
        doc.removeEventListener("fullscreenchange", updateFullscreenState);
        observer?.disconnect();
        tokenRef.current += 1;
        clearPlayerTimers();
        if (noticeTimerRef.current !== null) {
          window.clearTimeout(noticeTimerRef.current);
          noticeTimerRef.current = null;
        }
        destroyPlayer();
      };
    }, [iframeRef, updateFullscreenState]);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      host.toggleAttribute("inert", readOnly);
    }, [readOnly]);

    useEffect(() => {
      const element = noticeRef.current;
      if (!element) return;
      const supportsPopover =
        typeof element.showPopover === "function" &&
        typeof element.hidePopover === "function";
      const shouldShow = videoFullscreen && Boolean(notice);
      if (!supportsPopover) return;
      try {
        const open = element.matches(":popover-open");
        if (shouldShow && !open) element.showPopover();
        if (!shouldShow && open) element.hidePopover();
      } catch {
        /* popover unavailable in this browser */
      }
    }, [notice, videoFullscreen]);

    let style: CSSProperties = { display: "none" };
    if (layout) {
      const frameRect = iframeRef.current?.getBoundingClientRect();
      const parentRect =
        wrapperRef.current?.parentElement?.getBoundingClientRect();
      if (frameRect && parentRect) {
        style = {
          left: frameRect.left - parentRect.left + layout.x,
          top: frameRect.top - parentRect.top + layout.y,
          width: layout.width,
          height: layout.height,
        };
      }
    }

    return (
      <div
        ref={wrapperRef}
        className={`app-media-layer${blocked ? " is-blocked" : ""}${
          loading ? " is-busy" : ""
        }${readOnly ? " is-readonly" : ""}`}
        style={style}
        data-testid="app-media-layer"
      >
        <div ref={hostRef} className="app-media-layer__host" />
        {loading && !blocked && (
          <div className="app-media-layer__spinner" aria-hidden="true" />
        )}
        {blocked && (
          <button
            type="button"
            className="app-media-layer__activate"
            data-testid="app-media-activate"
            onClick={(event) => {
              event.stopPropagation();
              try {
                playerRef.current?.playVideo?.();
              } catch {
                /* ignore */
              }
              desiredPlayingRef.current = true;
              safeSetBlocked(false);
            }}
          >
            ▶
          </button>
        )}
        <div
          ref={noticeRef}
          popover="manual"
          className="app-media-layer__notice"
          role="status"
          aria-live="polite"
          data-testid="app-media-notice"
        >
          {notice}
        </div>
      </div>
    );
  },
);
