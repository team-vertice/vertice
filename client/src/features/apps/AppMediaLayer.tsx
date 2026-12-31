// Parent-side media player for sandboxed apps that hold the `media.youtube`
// permission. The app only sends high-level commands through its private
// MessagePort; the parent owns the network access and the actual player.
//
// Playback prefers an ad-free direct stream resolved through Piped. When no
// ad-free stream is available it falls back to the official privacy-enhanced
// YouTube embed (youtube-nocookie.com).
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import {
  parseYoutubeVideoId,
  resolveOurTuberMedia,
  type OurTuberMedia,
} from "./ourtuberMedia";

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

export type MediaProvider = "none" | "adfree" | "youtube";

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

export type AppMediaMessage =
  | { type: "vertice-app:media-state"; state: AppMediaState }
  | {
      type: "vertice-app:media-event";
      event: { type: "click" } | { type: "ended" };
    };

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
  const data = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  return {
    volume: Math.round(clampNumber(data.volume, 0, 100, DEFAULT_PREFERENCES.volume)),
    muted: Boolean(data.muted),
    language: normalizeLanguage(data.language ?? DEFAULT_PREFERENCES.language),
    captionsEnabled: Boolean(data.captionsEnabled),
    captionLanguage: String(data.captionLanguage ?? "").trim().slice(0, 32),
  };
}

interface YouTubeApi {
  Player: new (target: HTMLElement | string, options: Record<string, unknown>) => YouTubePlayer;
  PlayerState?: Record<string, number>;
}

interface YouTubePlayer {
  destroy?: () => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  mute?: () => void;
  unMute?: () => void;
  setVolume?: (volume: number) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  getVideoData?: () => { title?: string; author?: string; video_id?: string };
  loadModule?: (module: string) => void;
  unloadModule?: (module: string) => void;
  getOption?: (module: string, option: string, callback?: (value: unknown) => void) => unknown;
  setOption?: (module: string, option: string, value: unknown) => void;
}

let youtubeApiPromise: Promise<YouTubeApi> | null = null;

export function loadYouTubeIframeApi(): Promise<YouTubeApi> {
  if (typeof window === "undefined" || typeof document === "undefined")
    return Promise.reject(new Error("youtube-unavailable"));
  const scope = window as unknown as {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  };
  if (scope.YT?.Player) return Promise.resolve(scope.YT);
  if (youtubeApiPromise) return youtubeApiPromise;
  youtubeApiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    const previous = scope.onYouTubeIframeAPIReady;
    const finish = () => {
      if (scope.YT?.Player) resolve(scope.YT);
      else {
        youtubeApiPromise = null;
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
    const existing = document.querySelector<HTMLScriptElement>(
      "script[data-vertice-youtube-api]",
    );
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.dataset.verticeYoutubeApi = "1";
      script.onerror = () => {
        youtubeApiPromise = null;
        reject(new Error("youtube-unavailable"));
      };
      document.head.appendChild(script);
    }
  });
  return youtubeApiPromise;
}

export const AppMediaLayer = forwardRef<AppMediaLayerHandle, Props>(
  function AppMediaLayer({ iframeRef, onMessage }, ref) {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const hostRef = useRef<HTMLDivElement>(null);
    const [layout, setLayout] = useState<MediaRect | null>(null);
    const [, setViewportTick] = useState(0);
    const [blocked, setBlocked] = useState(false);
    const [busy, setBusy] = useState(false);

    const mountedRef = useRef(true);
    const sendRef = useRef(onMessage);
    sendRef.current = onMessage;
    const preferencesRef = useRef<MediaPreferences>({ ...DEFAULT_PREFERENCES });
    const stateRef = useRef<AppMediaState>(initialState(preferencesRef.current));
    const playerKindRef = useRef<MediaProvider>("none");
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const youtubeRef = useRef<YouTubePlayer | null>(null);
    const tokenRef = useRef(0);
    const pollRef = useRef<number | null>(null);
    const blockedTimerRef = useRef<number | null>(null);
    const pendingStartRef = useRef(0);
    const pendingRef = useRef<PendingLoad | null>(null);
    const captionsTimerRef = useRef<number | null>(null);

    const safeSetBlocked = (value: boolean) => {
      if (mountedRef.current) setBlocked(value);
    };
    const safeSetBusy = (value: boolean) => {
      if (mountedRef.current) setBusy(value);
    };

    function emitState() {
      if (!mountedRef.current) return;
      sendRef.current({
        type: "vertice-app:media-state",
        state: { ...stateRef.current },
      });
    }

    function emitEvent(event: { type: "click" } | { type: "ended" }) {
      if (!mountedRef.current) return;
      sendRef.current({ type: "vertice-app:media-event", event });
    }

    function patchState(patch: Partial<AppMediaState>, emit = true) {
      stateRef.current = { ...stateRef.current, ...patch };
      if (emit) emitState();
    }

    function stopTimers() {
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

    function destroyPlayersOnly() {
      stopTimers();
      if (videoRef.current) {
        const video = videoRef.current;
        videoRef.current = null;
        try {
          video.pause();
          video.removeAttribute("src");
          video.load();
        } catch {
          /* detached */
        }
        video.remove();
      }
      if (youtubeRef.current) {
        const player = youtubeRef.current;
        youtubeRef.current = null;
        try {
          player.destroy?.();
        } catch {
          /* already gone */
        }
      }
      const host = hostRef.current;
      if (host) host.replaceChildren();
      playerKindRef.current = "none";
      safeSetBlocked(false);
    }

    function destroyAll() {
      tokenRef.current += 1;
      pendingRef.current = null;
      destroyPlayersOnly();
      safeSetBusy(false);
    }

    function applyNativePreferences() {
      const video = videoRef.current;
      if (!video) return;
      const prefs = preferencesRef.current;
      try {
        video.volume = clampNumber(prefs.volume / 100, 0, 1, 1);
        video.muted = prefs.muted;
      } catch {
        /* volume may be read-only on some mobile browsers */
      }
      applyNativeCaptions();
    }

    function applyNativeCaptions() {
      const video = videoRef.current;
      if (!video) return;
      const prefs = preferencesRef.current;
      const tracks = Array.from(video.textTracks ?? []);
      const desired = (prefs.captionLanguage || prefs.language).toLowerCase();
      let chosen: TextTrack | null = null;
      if (prefs.captionsEnabled) {
        chosen =
          tracks.find(
            (track) =>
              String(track.language || "").toLowerCase() === desired ||
              String(track.language || "").toLowerCase().startsWith(baseLanguage(desired)),
          ) ??
          tracks.find((track) => String(track.language || "").toLowerCase().startsWith(baseLanguage(desired))) ??
          tracks[0] ??
          null;
      }
      for (const track of tracks) {
        track.mode = chosen && track === chosen ? "showing" : "disabled";
      }
    }

    function applyYouTubePreferences() {
      const player = youtubeRef.current;
      if (!player) return;
      const prefs = preferencesRef.current;
      try {
        player.setVolume?.(prefs.volume);
        if (prefs.muted) player.mute?.();
        else player.unMute?.();
      } catch {
        /* player not ready */
      }
      applyYouTubeCaptions();
    }

    function applyYouTubeCaptions() {
      const player = youtubeRef.current;
      if (!player) return;
      const prefs = preferencesRef.current;
      try {
        if (!prefs.captionsEnabled) {
          player.setOption?.("captions", "track", {});
          return;
        }
        const desired = (prefs.captionLanguage || prefs.language).toLowerCase();
        const tracks = stateRef.current.captions;
        const match =
          tracks.find((track) => track.code.toLowerCase() === desired) ??
          tracks.find((track) =>
            track.code.toLowerCase().startsWith(baseLanguage(desired)),
          ) ??
          tracks[0];
        if (match) {
          player.setOption?.("captions", "track", { languageCode: match.code });
        } else {
          player.setOption?.("captions", "track", {
            languageCode: baseLanguage(prefs.language),
          });
        }
      } catch {
        /* captions module not loaded */
      }
    }

    function applyPreferencesToPlayer() {
      if (playerKindRef.current === "adfree") applyNativePreferences();
      else if (playerKindRef.current === "youtube") applyYouTubePreferences();
    }

    function startPolling() {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => {
        if (playerKindRef.current === "adfree") {
          const video = videoRef.current;
          if (!video) return;
          const currentTime = Number.isFinite(video.currentTime)
            ? video.currentTime
            : stateRef.current.currentTime;
          const duration =
            Number.isFinite(video.duration) && video.duration > 0
              ? video.duration
              : stateRef.current.duration;
          stateRef.current = {
            ...stateRef.current,
            currentTime,
            duration,
            playing: !video.paused && !video.ended,
            buffering: Boolean(video.readyState >= 2 && video.readyState < 3 && !video.paused),
          };
          emitState();
        } else if (playerKindRef.current === "youtube") {
          const player = youtubeRef.current;
          if (!player) return;
          try {
            const currentTime = Number(player.getCurrentTime?.() ?? stateRef.current.currentTime);
            const duration = Number(player.getDuration?.() ?? stateRef.current.duration);
            const status = Number(player.getPlayerState?.() ?? -1);
            const meta = player.getVideoData?.();
            if (meta?.title && meta.title !== stateRef.current.title)
              patchState({ title: meta.title, author: meta.author || stateRef.current.author }, false);
            stateRef.current = {
              ...stateRef.current,
              currentTime: Number.isFinite(currentTime) ? currentTime : stateRef.current.currentTime,
              duration: Number.isFinite(duration) && duration > 0 ? duration : stateRef.current.duration,
              playing: status === 1,
              buffering: status === 3,
              ready: status !== -1 || stateRef.current.ready,
              loading: false,
            };
            emitState();
          } catch {
            /* player destroyed */
          }
        }
      }, 500);
    }

    function readYouTubeCaptions() {
      const player = youtubeRef.current;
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
        if (tracks.length) {
          patchState({ captions: tracks }, false);
          emitState();
          applyYouTubeCaptions();
        }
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

    function markYouTubeBlockedIfNeeded(token: number, expectedPlaying: boolean) {
      if (!expectedPlaying) return;
      if (blockedTimerRef.current !== null)
        window.clearTimeout(blockedTimerRef.current);
      blockedTimerRef.current = window.setTimeout(() => {
        if (token !== tokenRef.current) return;
        if (playerKindRef.current !== "youtube") return;
        try {
          if (youtubeRef.current?.getPlayerState?.() !== 1) safeSetBlocked(true);
        } catch {
          /* ignore */
        }
      }, 1400);
    }

    function requestNativePlay(token: number) {
      const video = videoRef.current;
      if (!video) return;
      const promise = video.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {
          if (token === tokenRef.current) safeSetBlocked(true);
        });
      }
    }

    function mountNativeVideo(
      media: OurTuberMedia,
      pending: PendingLoad,
      token: number,
    ) {
      if (token !== tokenRef.current) return;
      destroyPlayersOnly();
      pendingRef.current = pending;
      const host = hostRef.current;
      if (!host) return;
      playerKindRef.current = "adfree";
      const captions = media.subtitles.map((subtitle) => ({
        code: subtitle.code,
        name: subtitle.name,
        auto: subtitle.auto,
      }));
      const preferences = preferencesRef.current;
      patchState(
        {
          provider: "adfree",
          ready: false,
          loading: false,
          videoId: pending.videoId,
          playing: pending.playing,
          buffering: true,
          currentTime: pending.start,
          duration: media.duration,
          title: media.title,
          author: media.author,
          captions,
          error: null,
        },
        false,
      );

      const video = document.createElement("video");
      video.className = "app-media-layer__video";
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.preload = "auto";
      video.controls = false;
      if (media.subtitles.length > 0) video.crossOrigin = "anonymous";
      if (media.thumbnail) video.poster = media.thumbnail;
      for (const subtitle of media.subtitles) {
        const track = document.createElement("track");
        track.kind = "subtitles";
        track.label = subtitle.name;
        track.srclang = subtitle.code;
        track.src = subtitle.url;
        video.appendChild(track);
      }
      host.appendChild(video);
      videoRef.current = video;
      try {
        video.volume = clampNumber(preferences.volume / 100, 0, 1, 1);
        video.muted = preferences.muted;
      } catch {
        /* ignore */
      }

      let started = false;
      const startPlayback = () => {
        if (token !== tokenRef.current) return;
        try {
          const duration = Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : media.duration;
          const initial = clampNumber(pending.start, 0, duration > 0 ? duration : 1e9, 0);
          if (initial > 0) video.currentTime = initial;
        } catch {
          /* seek before metadata can fail */
        }
        applyNativeCaptions();
        if (pending.playing && !started) {
          started = true;
          requestNativePlay(token);
        }
      };

      video.addEventListener("loadedmetadata", () => {
        if (token !== tokenRef.current) return;
        patchState(
          {
            ready: true,
            loading: false,
            duration:
              Number.isFinite(video.duration) && video.duration > 0
                ? video.duration
                : media.duration,
            currentTime: clampNumber(
              pending.start,
              0,
              Number.isFinite(video.duration) && video.duration > 0
                ? video.duration
                : 1e9,
              0,
            ),
          },
          false,
        );
        emitState();
        startPlayback();
      });
      video.addEventListener("canplay", () => {
        if (token !== tokenRef.current) return;
        patchState({ ready: true, loading: false, buffering: false });
        startPlayback();
      });
      video.addEventListener("playing", () => {
        if (token !== tokenRef.current) return;
        safeSetBlocked(false);
        patchState({ ready: true, playing: true, buffering: false, loading: false });
      });
      video.addEventListener("pause", () => {
        if (token !== tokenRef.current) return;
        if (!video.ended) patchState({ playing: false, buffering: false });
      });
      video.addEventListener("waiting", () => {
        if (token !== tokenRef.current) return;
        patchState({ buffering: true });
      });
      video.addEventListener("timeupdate", () => {
        if (token !== tokenRef.current) return;
        stateRef.current = {
          ...stateRef.current,
          currentTime: Number.isFinite(video.currentTime)
            ? video.currentTime
            : stateRef.current.currentTime,
        };
      });
      video.addEventListener("ended", () => {
        if (token !== tokenRef.current) return;
        patchState({ playing: false, currentTime: stateRef.current.duration });
        emitEvent({ type: "ended" });
      });
      video.addEventListener("error", () => {
        if (token !== tokenRef.current) return;
        fallbackToYouTube(
          pending.videoId,
          {
            videoId: pending.videoId,
            start: Number.isFinite(video.currentTime)
              ? video.currentTime
              : pending.start,
            playing: Boolean(stateRef.current.playing),
          },
          token,
        );
      });

      video.src = media.stream.url;
      video.load();
      startPolling();
      emitState();
    }

    function fallbackToYouTube(
      videoId: string,
      pending: PendingLoad,
      token: number,
    ) {
      if (token !== tokenRef.current) return;
      const nextToken = ++tokenRef.current;
      destroyPlayersOnly();
      mountYouTube(videoId, pending, nextToken);
    }

    function mountYouTube(
      videoId: string,
      pending: PendingLoad,
      token: number,
    ) {
      if (token !== tokenRef.current) return;
      destroyPlayersOnly();
      pendingRef.current = pending;
      const host = hostRef.current;
      if (!host) return;
      playerKindRef.current = "youtube";
      pendingStartRef.current = pending.start;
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
        false,
      );
      emitState();

      const target = document.createElement("div");
      target.className = "app-media-layer__yt";
      host.replaceChildren(target);

      loadYouTubeIframeApi()
        .then((YT) => {
          if (token !== tokenRef.current) return;
          if (!target.isConnected) return;
          const player = new YT.Player(target, {
            width: "100%",
            height: "100%",
            videoId,
            host: "https://www.youtube-nocookie.com",
            playerVars: {
              autoplay: 0,
              controls: 0,
              rel: 0,
              modestbranding: 1,
              iv_load_policy: 3,
              playsinline: 1,
              disablekb: 1,
              fs: 0,
              enablejsapi: 1,
              cc_load_policy: 0,
              hl: preferences.language,
              cc_lang_pref: baseLanguage(preferences.language),
              origin: window.location.origin,
            },
            events: {
              onReady: () => {
                if (token !== tokenRef.current) return;
                stateRef.current = {
                  ...stateRef.current,
                  ready: true,
                  loading: false,
                };
                applyYouTubePreferences();
                try {
                  const current = player.getVideoData?.();
                  if (current?.title)
                    patchState(
                      {
                        title: current.title,
                        author: current.author || "",
                        duration: Number(player.getDuration?.() ?? 0) || 0,
                      },
                      false,
                    );
                } catch {
                  /* ignore */
                }
                emitState();
                try {
                  player.loadModule?.("captions");
                } catch {
                  /* captions optional */
                }
                captionsTimerRef.current = window.setTimeout(() => {
                  if (token !== tokenRef.current) return;
                  readYouTubeCaptions();
                  applyYouTubeCaptions();
                }, 700);
                const start = clampNumber(pendingStartRef.current, 0, 1e9, 0);
                if (start > 0) {
                  try {
                    player.seekTo?.(start, true);
                  } catch {
                    /* ignore */
                  }
                }
                if (pending.playing) {
                  try {
                    player.playVideo?.();
                  } catch {
                    /* ignore */
                  }
                  markYouTubeBlockedIfNeeded(token, true);
                }
              },
              onStateChange: (event: { data?: number }) => {
                if (token !== tokenRef.current) return;
                const status = Number(event?.data ?? -1);
                const currentTime = Number(player.getCurrentTime?.() ?? 0);
                const duration = Number(player.getDuration?.() ?? 0);
                const meta = player.getVideoData?.();
                patchState(
                  {
                    ready: true,
                    loading: false,
                    playing: status === 1,
                    buffering: status === 3,
                    currentTime: Number.isFinite(currentTime)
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
                emitState();
                if (status === 1) {
                  safeSetBlocked(false);
                  if (blockedTimerRef.current !== null) {
                    window.clearTimeout(blockedTimerRef.current);
                    blockedTimerRef.current = null;
                  }
                }
                if (status === 0) emitEvent({ type: "ended" });
                if (status === 5 || status === -1) {
                  const start = clampNumber(pendingStartRef.current, 0, 1e9, 0);
                  if (start > 0) {
                    try {
                      player.seekTo?.(start, true);
                    } catch {
                      /* ignore */
                    }
                    pendingStartRef.current = 0;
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
          youtubeRef.current = player;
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
      const videoId = parseYoutubeVideoId(command.videoId ?? command.url);
      if (!videoId) {
        patchState({ error: "invalid-video" });
        return;
      }
      const start = clampNumber(command.start ?? command.startSeconds, 0, 1e9, 0);
      const playing = Boolean(command.playing);
      const pending: PendingLoad = { videoId, start, playing };
      if (
        stateRef.current.videoId === videoId &&
        !stateRef.current.error &&
        (playerKindRef.current !== "none" || pendingRef.current)
      ) {
        seekVideo(start);
        if (playing) playVideo();
        else pauseVideo();
        return;
      }
      const token = ++tokenRef.current;
      pendingRef.current = pending;
      destroyPlayersOnly();
      safeSetBusy(true);
      const prefs = preferencesRef.current;
      patchState(
        {
          provider: "none",
          ready: false,
          loading: true,
          videoId,
          playing,
          buffering: false,
          currentTime: start,
          duration: 0,
          title: "",
          author: "",
          captions: [],
          error: null,
          volume: prefs.volume,
          muted: prefs.muted,
          language: prefs.language,
          captionsEnabled: prefs.captionsEnabled,
          captionLanguage: prefs.captionLanguage,
        },
        true,
      );
      void resolveOurTuberMedia(videoId, { timeoutMs: 4500 })
        .then((media) => {
          if (token !== tokenRef.current) return;
          safeSetBusy(false);
          if (media) mountNativeVideo(media, pending, token);
          else mountYouTube(videoId, pending, token);
        })
        .catch(() => {
          if (token !== tokenRef.current) return;
          safeSetBusy(false);
          mountYouTube(videoId, pending, token);
        });
    }

    function playVideo() {
      if (playerKindRef.current === "none") {
        if (!pendingRef.current) return;
        pendingRef.current.playing = true;
        patchState({ playing: true });
        return;
      }
      if (playerKindRef.current === "adfree") {
        const video = videoRef.current;
        if (!video) return;
        if (pendingRef.current && !stateRef.current.ready)
          pendingRef.current.playing = true;
        patchState({ playing: true }, false);
        requestNativePlay(tokenRef.current);
        emitState();
      } else if (playerKindRef.current === "youtube") {
        patchState({ playing: true }, false);
        if (!youtubeRef.current || !stateRef.current.ready) {
          if (pendingRef.current) pendingRef.current.playing = true;
        } else {
          try {
            youtubeRef.current.playVideo?.();
            markYouTubeBlockedIfNeeded(tokenRef.current, true);
          } catch {
            safeSetBlocked(true);
          }
        }
        emitState();
      }
    }

    function pauseVideo() {
      if (playerKindRef.current === "none") {
        if (!pendingRef.current) return;
        pendingRef.current.playing = false;
        patchState({ playing: false });
        return;
      }
      if (playerKindRef.current === "adfree") {
        const video = videoRef.current;
        if (!video) return;
        if (pendingRef.current) pendingRef.current.playing = false;
        try {
          video.pause();
        } catch {
          /* ignore */
        }
        patchState({ playing: false, buffering: false });
      } else if (playerKindRef.current === "youtube") {
        if (pendingRef.current) pendingRef.current.playing = false;
        if (youtubeRef.current && stateRef.current.ready) {
          try {
            youtubeRef.current.pauseVideo?.();
          } catch {
            /* ignore */
          }
        }
        safeSetBlocked(false);
        patchState({ playing: false, buffering: false });
      }
    }

    function seekVideo(rawTime: unknown) {
      const time = clampNumber(rawTime, 0, 1e9, 0);
      pendingStartRef.current = time;
      if (playerKindRef.current === "none") {
        if (pendingRef.current) pendingRef.current.start = time;
        patchState({ currentTime: time });
        return;
      }
      if (playerKindRef.current === "adfree") {
        const video = videoRef.current;
        if (!video) return;
        if (pendingRef.current) pendingRef.current.start = time;
        try {
          const duration = Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : stateRef.current.duration;
          if (video.readyState >= 1)
            video.currentTime = clampNumber(time, 0, duration > 0 ? duration : 1e9, 0);
        } catch {
          /* ignore */
        }
        patchState({ currentTime: time }, false);
        emitState();
      } else if (playerKindRef.current === "youtube") {
        if (pendingRef.current) pendingRef.current.start = time;
        if (youtubeRef.current && stateRef.current.ready) {
          try {
            youtubeRef.current.seekTo?.(time, true);
          } catch {
            /* ignore */
          }
        }
        patchState({ currentTime: time }, false);
        emitState();
      } else {
        patchState({ currentTime: time });
      }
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
        playerKindRef.current === "youtube" &&
        youtubeRef.current
      ) {
        const player = youtubeRef.current;
        const videoId = stateRef.current.videoId;
        if (!videoId) return;
        let time = stateRef.current.currentTime;
        let playing = stateRef.current.playing;
        try {
          time = Number(player.getCurrentTime?.() ?? time);
          playing = player.getPlayerState?.() === 1 || stateRef.current.playing;
        } catch {
          /* keep */
        }
        const token = ++tokenRef.current;
        destroyPlayersOnly();
        mountYouTube(videoId, { videoId, start: time, playing }, token);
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
          if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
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
        case "unload":
          destroyAll();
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

    useEffect(() => {
      mountedRef.current = true;
      const bump = () => {
        if (mountedRef.current) setViewportTick((value) => value + 1);
      };
      window.addEventListener("resize", bump);
      window.addEventListener("scroll", bump, true);
      let observer: ResizeObserver | null = null;
      const frame = iframeRef.current;
      if (typeof ResizeObserver !== "undefined" && frame) {
        observer = new ResizeObserver(bump);
        observer.observe(frame);
        if (frame.parentElement) observer.observe(frame.parentElement);
      }
      return () => {
        mountedRef.current = false;
        window.removeEventListener("resize", bump);
        window.removeEventListener("scroll", bump, true);
        observer?.disconnect();
        tokenRef.current += 1;
        destroyPlayersOnly();
      };
    }, [iframeRef]);

    let style: CSSProperties = { display: "none" };
    if (layout) {
      const frameRect = iframeRef.current?.getBoundingClientRect();
      const parentRect = wrapperRef.current?.parentElement?.getBoundingClientRect();
      if (frameRect && parentRect) {
        style = {
          left: frameRect.left - parentRect.left + layout.x,
          top: frameRect.top - parentRect.top + layout.y,
          width: layout.width,
          height: layout.height,
        };
      } else {
        style = { display: "none" };
      }
    }

    return (
      <div
        ref={wrapperRef}
        className={`app-media-layer${blocked ? " is-blocked" : ""}${busy ? " is-busy" : ""}`}
        style={style}
        data-testid="app-media-layer"
        onClick={(event) => {
          if (blocked || busy) return;
          event.stopPropagation();
          emitEvent({ type: "click" });
        }}
      >
        <div ref={hostRef} className="app-media-layer__host" />
        {busy && <div className="app-media-layer__spinner" aria-hidden="true" />}
        {blocked && (
          <button
            type="button"
            className="app-media-layer__activate"
            data-testid="app-media-activate"
            onClick={(event) => {
              event.stopPropagation();
              if (playerKindRef.current === "adfree") {
                requestNativePlay(tokenRef.current);
                safeSetBlocked(false);
              } else {
                try {
                  youtubeRef.current?.playVideo?.();
                } catch {
                  /* ignore */
                }
                safeSetBlocked(false);
              }
            }}
          >
            ▶
          </button>
        )}
      </div>
    );
  },
);
