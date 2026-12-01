// Auto-update through the official Vértice release feed.
//
// electron-updater is deliberately injected: the main process decides when it
// is safe to load it, and the tests here can exercise the state machine without
// opening an Electron window.
//
// The feed is the GitHub Releases channel of this repository, never the server
// the person is connected to. A self-hosted server must not be able to push
// executable updates. The update is downloaded in the background and installed
// when the app closes; the interface may also offer "restart now".
import { OFFICIAL_UPDATE_URL } from "./update-source.js";

export const UPDATE_EVENT = "vertice:atualizacao";

const DEFAULT_INTERVAL = 4 * 60 * 60 * 1000;
const INITIAL_WAIT = 2500;

export function unavailableState(motivo, versaoAtual = null) {
  return { estado: "indisponivel", motivo, versaoAtual };
}

export function createUpdater({
  app,
  autoUpdater,
  onChange = () => {},
  isPackaged,
  platform = process.platform,
  env = process.env,
  interval = DEFAULT_INTERVAL,
}) {
  let state = isPackaged
    ? { estado: "indisponivel", motivo: "sem-feed", versaoAtual: app.getVersion() }
    : unavailableState("desenvolvimento", app.getVersion());
  let timer = null;
  let initialTimer = null;
  let started = false;
  let checking = false;

  const publish = (change) => {
    state = { ...state, ...change };
    onChange(state);
    return state;
  };

  const api = {
    status: () => state,
    stop() {
      if (timer) clearInterval(timer);
      if (initialTimer) clearTimeout(initialTimer);
      timer = null;
      initialTimer = null;
    },
  };

  if (!isPackaged) {
    return {
      ...api,
      start: () => state,
      check: async () => state,
      install: () => ({ error: "Updates are only available in the installed app." }),
    };
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.autoRunAppAfterInstall = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = {
    info: (message) => console.log(`[update] ${message}`),
    warn: (message) => console.warn(`[update] ${message}`),
    error: (message) => console.error(`[update] ${message}`),
    debug: (message) => console.log(`[update] ${message}`),
  };

  autoUpdater.on("checking-for-update", () =>
    publish({ estado: "verificando", erro: undefined }),
  );
  autoUpdater.on("update-available", (info) =>
    publish({
      estado: "disponivel",
      versao: info?.version ?? state.versao,
      percentual: 0,
      erro: undefined,
    }),
  );
  autoUpdater.on("update-not-available", (info) =>
    publish({
      estado: "atualizada",
      versao: info?.version ?? state.versaoAtual,
      percentual: undefined,
      erro: undefined,
    }),
  );
  autoUpdater.on("download-progress", (progress) =>
    publish({
      estado: "baixando",
      percentual: Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0))),
    }),
  );
  autoUpdater.on("update-downloaded", (info) =>
    publish({
      estado: "pronta",
      versao: info?.version ?? state.versao,
      percentual: 100,
      erro: undefined,
    }),
  );
  autoUpdater.on("error", (error) => {
    const detail = String(error?.message || error || "");
    // A release without the feed asset is not a broken client: it simply has
    // no build for this platform yet.
    if (/404|not found|ENOENT/i.test(detail))
      return publish({ estado: "indisponivel", motivo: "sem-feed", erro: detail });
    publish({ estado: "erro", erro: detail });
  });

  const configure = () => {
    autoUpdater.setFeedURL({ provider: "generic", url: OFFICIAL_UPDATE_URL });
    console.log(`[update] feed: ${OFFICIAL_UPDATE_URL}`);
  };

  const check = async () => {
    if (!started || checking) return state;
    if (state.estado === "baixando" || state.estado === "pronta")
      return state;
    checking = true;
    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      const detail = String(error?.message || error || "");
      if (/404|not found|ENOENT/i.test(detail))
        publish({ estado: "indisponivel", motivo: "sem-feed", erro: detail });
      else publish({ estado: "erro", erro: detail });
    } finally {
      checking = false;
    }
    return state;
  };

  const start = () => {
    if (started) return state;
    started = true;
    configure();
    initialTimer = setTimeout(() => {
      initialTimer = null;
      void check();
    }, INITIAL_WAIT);
    timer = setInterval(() => void check(), interval);
    return state;
  };

  const install = () => {
    if (state.estado !== "pronta")
      return { error: "No update ready to install." };
    // Silent: the NSIS updater runs with /S. The assisted wizard is only for
    // the first installation; an update should look like Discord/Steam.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return { ok: true };
  };

  return { ...api, start, check, install };
}
