import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  powerSaveBlocker,
  protocol,
  screen,
  session,
  shell,
  Tray,
  WebContentsView,
} from "electron";
import { createRequire } from "node:module";
import { createConnection } from "node:net";
import { WebSocket } from "ws";
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { startVerticeServer } from "../server/server.js";
import {
  createEditorBridge,
  startEditorBridgeServer,
} from "./editor-bridge.js";
import { activeSeason } from "../shared/seasons.js";
import { createThemeLibrary } from "./theme-library.js";
import { createPassiveListener, isValidGlobalShortcut } from "./shortcuts.js";
import { deepLinkFromArgv, parseVerticeLink } from "./deep-link.js";
import { shouldReloadContentView } from "./content-view.js";
import { createTray } from "./tray.js";
import { desktopLanguage, normalizeLanguage, translate } from "./i18n.js";
import { MAX_STACK, stackPosition } from "./notifications.js";
import { createSystemAudioCapture } from "./audio-capture.js";
import { createVpnAgent } from "./vpn/agent.js";
import {
  isVpnId,
  parseVpnAddress,
  vpnEntry,
  vpnId,
  vpnTunnelPort,
} from "./vpn-address.js";
import { openVpnTunnel } from "./vpn-tunnel.js";
import { createSessionJob } from "./session-job.js";
import {
  createUpdater,
  unavailableState,
  UPDATE_EVENT,
} from "./updater.js";
import { PROTOCOL } from "../shared/version.js";

const currentDir = dirname(fileURLToPath(import.meta.url));

// The device theme library is served through its own scheme so assets keep
// working when the app is loaded from a remote server or when the embedded
// server changes ports.
protocol.registerSchemesAsPrivileged([
  {
    scheme: "vertice-tema",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

/** Local theme library, created once the app knows its userData folder. */
let themeLibrary = null;
/** Local editor bridge hosted by Electron (independent from the server). */
let editorBridge = null;
let editorBridgeHttp = null;
let editorBridgeUrl = "";
let editorBridgeIpcRegistered = false;
let editorBridgeStopping = null;

// Windows: one job object owns the VPN agent and the audio helper. It is
// started before any of them (in `whenReady`) so neither survives the app.
const sessionJob = createSessionJob({
  app,
  log: (line) => writeLog("vpn", line),
});

const systemAudio = createSystemAudioCapture({
  platform: process.platform,
  onFrame: (pcm) => {
    // The capture belongs to the server view that asked for it, even after the
    // person switches to another server.
    sendToView(
      captureOwner ?? activeViewId ?? selectedViewId(),
      "vertice:process-loopback-frame",
      pcm,
    );
  },
  onSpawn: (pid) => sessionJob.track(pid),
});

const requestedPort = Number(process.env.PORT || 8081);

// The persistent shell owns the top bar and the server rail. The server client
// lives in a WebContentsView placed in the remaining rectangle.
const SHELL_TOP_BAR = 42;
const SHELL_RAIL = 76;

// Same number as the server and the web client: the handshake only makes sense if
// all three ends of the project carry the same notion of compatibility.
const VERSION = JSON.parse(
  readFileSync(join(currentDir, "..", "package.json"), "utf8"),
).version;

// Language of the main-process screens. `VERTICE_IDIOMA` wins; without it, the
// system locale decides (Chromium is already born with it).
let currentLanguage = desktopLanguage();
const environmentLanguage = normalizeLanguage(process.env.VERTICE_IDIOMA);
if (environmentLanguage) app.commandLine.appendSwitch("lang", environmentLanguage);

// Chromium paints webContents white before the page's first frame. With a
// transparent default background, the window's dark backgroundColor shows
// through instead of a white flash while the shell/splash loads.
app.commandLine.appendSwitch("default-background-color", "00000000");

// Remote server: the app becomes only the client and starts no server at all.
// Precedence: --server=... > VERTICE_SERVER > the user's config.json.
function normalizeServer(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  // A machine address on the local network is usually typed without a scheme
  // ("192.168.0.10:8081", "servidor.local"). Requiring http:// by hand only creates
  // friction; when in doubt, assume http, which is what a local-network server
  // serves.
  const comEsquema = /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
    ? text
    : `http://${text}`;
  try {
    const url = new URL(comEsquema);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function configuredServer() {
  const fromCommandLine = process.argv
    .find((arg) => arg.startsWith("--server="))
    ?.slice("--server=".length);
  const raw =
    fromCommandLine || process.env.VERTICE_SERVER || configState().selected;
  if (!raw) return null;
  if (isVpnId(raw)) return raw;
  const vpn = parseVpnAddress(raw);
  if (vpn) return vpnId(vpn.address);
  const origin = normalizeServer(raw);
  if (!origin)
    console.error(`[vertice] invalid server address: ${raw}`);
  return origin;
}

// "Never configured" is different from "chose this machine's server": the
// latter writes server: null, and it makes no sense to ask again.
function needsSetup() {
  // On Windows, the installer asks.
  if (process.platform === "win32") return false;
  if (process.env.VERTICE_SMOKE === "1") return false;
  if (process.env.VERTICE_TEST_SCRIPT && !process.env.VERTICE_SETUP_SCRIPT)
    return false;
  if (configuredServer()) return false;
  return readConfig() === null;
}

// Two configuration sources: the user's (editable at any time) and the
// one the Windows installer writes with the address provided during installation.
function configFiles() {
  const files = [join(app.getPath("userData"), "config.json")];
  if (app.isPackaged)
    files.push(join(process.resourcesPath, "app-config.json"));
  return files;
}

function userConfigFile() {
  return join(app.getPath("userData"), "config.json");
}

function readConfig() {
  for (const file of configFiles()) {
    try {
      const conteudo = JSON.parse(readFileSync(file, "utf8"));
      if (
        conteudo &&
        typeof conteudo === "object" &&
        ("server" in conteudo ||
          "servers" in conteudo ||
          "selected" in conteudo)
      )
        return conteudo;
    } catch {
      /* missing or invalid file: try the next one */
    }
  }
  return null;
}

function serverEntry(rawUrl, rawName = "") {
  const origin = normalizeServer(rawUrl);
  if (!origin) return null;
  let hostname = origin;
  try {
    hostname = new URL(origin).hostname.replace(/^www\./i, "");
  } catch {
    /* keep the origin */
  }
  return {
    id: origin,
    url: origin,
    name: String(rawName ?? "").trim().slice(0, 40) || hostname,
    addedAt: Date.now(),
  };
}

function cleanServers(value) {
  const servers = [];
  for (const item of Array.isArray(value) ? value : []) {
    const vpn =
      item?.kind === "vpn" || parseVpnAddress(item?.vpnAddress ?? item?.url);
    if (vpn) {
      const entry = vpnEntry(
        item?.vpnAddress ?? item?.url,
        item?.name,
        item?.vpnPassword ?? item?.password,
      );
      if (!entry || servers.some((server) => server.id === entry.id)) continue;
      entry.addedAt = Number(item?.addedAt) || Date.now();
      servers.push(entry);
      continue;
    }
    const origin = normalizeServer(item?.url ?? item);
    if (!origin || servers.some((server) => server.url === origin)) continue;
    servers.push({
      id: origin,
      url: origin,
      name: String(item?.name ?? "").trim().slice(0, 40) ||
        new URL(origin).hostname.replace(/^www\./i, ""),
      addedAt: Number(item?.addedAt) || Date.now(),
    });
  }
  return servers;
}

/**
 * The selected server plus the device-wide list. Old installs only had
 * `server`; it becomes the first entry and stays selected after the update.
 */
function configState() {
  const raw = readConfig() ?? {};
  const selectedRaw =
    typeof raw.selected === "string" ? raw.selected : raw.server;
  const selectedVpn = parseVpnAddress(selectedRaw);
  const selected = selectedVpn
    ? vpnId(selectedVpn.address)
    : isVpnId(selectedRaw)
      ? selectedRaw
      : normalizeServer(selectedRaw);
  let servers = cleanServers(raw.servers);
  if (
    selected &&
    !servers.some((entry) => entry.id === selected || entry.url === selected)
  ) {
    const entry = isVpnId(selected)
      ? vpnEntry(selected.slice(4))
      : serverEntry(selected);
    if (entry) servers = [entry, ...servers];
  }
  return {
    raw,
    servers,
    selected,
    badges:
      raw.badges && typeof raw.badges === "object" ? { ...raw.badges } : {},
    themes:
      raw.themes && typeof raw.themes === "object" ? { ...raw.themes } : {},
  };
}

function writeConfig(next) {
  const file = userConfigFile();
  const raw = readConfig() ?? {};
  const value = { ...raw, ...next };
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temporary, file);
}

/** Old installs only had `server`; seed the rail with it and keep it selected. */
function migrateServerConfig() {
  const state = configState();
  const raw = state.raw ?? {};
  if ("servers" in raw && "selected" in raw) return state;
  writeConfig({
    server: state.selected,
    selected: state.selected,
    servers: state.servers,
  });
  return configState();
}

// First-run screen: runs before any connection, loaded from a
// local file, because at this point it is not yet known which server to use.
let serverChoice = null;
// Between closing the setup screen and opening the main window there is
// no window; without this flag Electron would quit the app in that interval.
let settingUp = false;

function openInitialSetup(reason = null) {
  settingUp = true;
  return new Promise((resolve) => {
    const appWindow = new BrowserWindow({
      width: 480,
      height: 620,
      resizable: false,
      backgroundColor: "#101312",
      title: "Vértice",
      icon: getWindowIcon(),
      webPreferences: {
        preload: join(currentDir, "setup-preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    appWindow.setMenuBarVisibility(false);
    serverChoice = { resolve, window: appWindow };
    appWindow
      .loadFile(join(currentDir, "setup.html"), {
        query: {
          lang: currentLanguage,
          recovery: reason ? "1" : "0",
          server: configuredServer() ?? "",
        },
      })
      .then(async () => {
      // The reason the screen came back must appear on it, otherwise the person
      // retypes the same address.
      if (reason)
        await appWindow.webContents.executeJavaScript(
          `window.verticeMotivo = ${JSON.stringify(reason)};` +
            `window.verticeEndereco = ${JSON.stringify(configuredServer())};` +
            `document.dispatchEvent(new Event("vertice:reason"));`,
        );
      if (app.isPackaged || !process.env.VERTICE_SETUP_SCRIPT) return;
      const script = await readFile(process.env.VERTICE_SETUP_SCRIPT, "utf8");
      appWindow.webContents
        .executeJavaScript(
          `window.VERTICE_SETUP_URL = ${JSON.stringify(process.env.VERTICE_SETUP_URL || "")};` +
            `window.VERTICE_IMPOSTOR = ${JSON.stringify(process.env.VERTICE_IMPOSTOR || "")};`,
        )
        .then(() => appWindow.webContents.executeJavaScript(script, true))
        .then((result) => console.log(`SETUP ${JSON.stringify(result)}`))
        .catch((error) => console.error("[vertice] screen script:", error));
    });
    appWindow.on("closed", () => {
      // Closing without choosing means giving up on opening the app.
      if (!serverChoice) return;
      serverChoice = null;
      resolve(false);
    });
  });
}

/**
 * Checks that the address really is a Vértice server.
 *
 * Responding to a request proves nothing: any site in the world returns
 * a page. What distinguishes it is speaking the protocol — opening the WebSocket and
 * sending the opening messages. Without this check, any address was saved
 * and the app restarted pointing at nothing, with no way back.
 */
/**
 * Translates the failure into something that says what to do. "Unexpected server response:
 * 200" is true and helps no one: whoever typed a website's address
 * needs to read that it is not a Vértice server.
 */
function explainFailure(origin, error) {
  const text = String(error?.message || error?.code || "");
  if (/Unexpected server response/i.test(text))
    return translate("setup.notVertice", { origin: origin }, currentLanguage);
  if (/ECONNREFUSED/i.test(text))
    return translate("setup.refused", { origin: origin }, currentLanguage);
  if (/ENOTFOUND|EAI_AGAIN/i.test(text))
    return translate("setup.notFound", { origin: origin }, currentLanguage);
  if (/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH/i.test(text))
    return translate("setup.unreachable", { origin: origin }, currentLanguage);
  if (/certificate|SSL|TLS/i.test(text))
    return translate("setup.certificate", { origin: origin }, currentLanguage);
  return text
    ? translate("setup.genericDetail", { origin: origin, detail: text }, currentLanguage)
    : translate("setup.generic", { origin: origin }, currentLanguage);
}

function verifyServer(origin, timeoutMs = 8000) {
  return new Promise((resolve) => {
    let socket;
    let finished = false;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        socket?.terminate();
      } catch {
        /* already down */
      }
      resolve(result);
    };
    const timer = setTimeout(
      () =>
        finish({
          error: translate("setup.timeout", { origin: origin }, currentLanguage),
        }),
      timeoutMs,
    );

    try {
      socket = new WebSocket(origin.replace(/^http/, "ws"));
    } catch (failure) {
      return finish({ error: explainFailure(origin, failure) });
    }

    // Do not present the client here. The handshake is enough to prove that the
    // address is a Vértice server; presenting it would make an old client fail
    // in the setup screen instead of reaching the in-app update notice.
    socket.on("error", (error) => finish({ error: explainFailure(origin, error) }));
    socket.on("close", () =>
      finish({
        error: translate("setup.closed", { origin: origin }, currentLanguage),
      }),
    );
    socket.on("message", (data) => {
      let message;
      try {
        message = JSON.parse(String(data));
      } catch {
        return finish({
          error: translate("setup.notVertice", { origin: origin }, currentLanguage),
        });
      }
      if (message?.type === "incompatible")
        return finish({ error: message.message });
      if (message?.type !== "vertice")
        return finish({
          error: translate("setup.notVertice", { origin: origin }, currentLanguage),
        });
      if (message.protocol !== PROTOCOL)
        return finish({
          error: translate(
            "setup.versionMismatch",
            {
              origin,
              version: message.version,
              protocol: message.protocol,
              appVersion: VERSION,
              appProtocol: PROTOCOL,
            },
            currentLanguage,
          ),
        });
      finish({ ok: true, version: message.version });
    });
  });
}

async function saveServer(raw) {
  const origin = raw === null || raw === "" ? null : normalizeServer(raw);
  if (raw && !origin)
    return { error: translate("setup.invalidAddress", {}, currentLanguage) };
  if (origin) {
    const verification = await verifyServer(origin);
    if (verification.error) return verification;
  }
  const state = configState();
  let servers = state.servers;
  if (origin && !servers.some((entry) => entry.url === origin)) {
    const entry = serverEntry(origin);
    if (entry) servers = [entry, ...servers];
  }
  // Keep `server` in sync for one release so a rollback still opens the same
  // address; `selected` is the new source of truth.
  writeConfig({ server: origin, selected: origin, servers });
  log(origin ? `saved server: ${origin}` : "saved server: this machine");
  return { ok: true, server: origin };
}
function selectedEntry() {
  const state = configState();
  const selected = configuredServer();
  if (!selected) return null;
  const found = state.servers.find(
    (entry) => entry.id === selected || entry.url === selected,
  );
  if (found) return found;
  return isVpnId(selected)
    ? vpnEntry(selected.slice(4))
    : serverEntry(selected);
}

function selectedViewId() {
  return configuredServer() ?? "local";
}

function metaFor(id) {
  let meta = contentMeta.get(id);
  if (!meta) {
    meta = {
      status: "loading",
      error: "",
      room: "",
      voice: false,
      failed: false,
      url: "",
      name: "",
    };
    contentMeta.set(id, meta);
  }
  return meta;
}

function shellState() {
  const state = configState();
  const selected = configuredServer();
  let servers = state.servers;
  if (
    selected &&
    !servers.some((entry) => entry.id === selected || entry.url === selected)
  ) {
    const entry = isVpnId(selected)
      ? vpnEntry(selected.slice(4))
      : serverEntry(selected);
    if (entry) servers = [entry, ...servers];
  }
  servers = servers.map((entry) => {
    if (entry.kind !== "vpn") return entry;
    const url = metaFor(entry.id).url || "";
    return {
      ...entry,
      resolvedUrl: /^https?:/i.test(url) ? url : "",
    };
  });
  const voices = {};
  for (const [id, meta] of contentMeta) if (meta.voice) voices[id] = true;
  return {
    servers,
    selected,
    badges: badgeCache ?? state.badges,
    themes: themeCache ?? state.themes,
    voices,
    content: contentStatus,
    season: activeSeason(),
  };
}

function sendToShell(channel, payload) {
  if (!shellReady || !mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function sendToView(id, channel, payload) {
  const view = contentViews.get(id);
  if (!view || view.webContents.isDestroyed()) return;
  view.webContents.send(channel, payload);
}

function sendToContent(channel, payload) {
  const id = activeViewId ?? selectedViewId();
  sendToView(id, channel, payload);
}

/** Sends a local-theme event to every loaded server view. */
function broadcastToContent(channel, payload, exceptWebContentsId = null) {
  for (const view of contentViews.values()) {
    if (!view || view.webContents.isDestroyed()) continue;
    if (
      exceptWebContentsId !== null &&
      view.webContents.id === exceptWebContentsId
    )
      continue;
    view.webContents.send(channel, payload);
  }
}

function sendShortcut(action) {
  // A global mute/deafen belongs to the voice call, not to whichever server
  // happens to be visible. If there is no call, send it to the active view.
  const targets = [];
  for (const [id, meta] of contentMeta) if (meta.voice) targets.push(id);
  if (!targets.length) targets.push(activeViewId ?? selectedViewId());
  for (const id of new Set(targets))
    sendToView(id, "vertice:atalho", action);
}

function broadcastShellState() {
  sendToShell("vertice:shell-state", shellState());
}

function setViewMeta(id, next) {
  const meta = { ...metaFor(id), ...next };
  contentMeta.set(id, meta);
  if (id === selectedViewId()) {
    contentStatus = meta;
    sendToShell("vertice:shell-content", contentStatus);
  }
  if ("voice" in next) broadcastShellState();
}

function syncActiveContent() {
  const id = selectedViewId();
  contentStatus = { ...metaFor(id) };
  sendToShell("vertice:shell-content", contentStatus);
  broadcastShellState();
  applyBrand(id);
}

function contentBounds() {
  if (!mainWindow || mainWindow.isDestroyed())
    return { x: 0, y: 0, width: 0, height: 0 };
  const [width, height] = mainWindow.getContentSize();
  // The stage's fullscreen button uses the HTML Fullscreen API. A plain
  // WebContentsView would only fill its own rectangle (the shell stays around
  // it), so the active view takes the whole window while it is fullscreen.
  if (contentView && htmlFullscreenView === contentView)
    return { x: 0, y: 0, width, height };
  return {
    x: SHELL_RAIL,
    y: SHELL_TOP_BAR,
    width: Math.max(0, width - SHELL_RAIL),
    height: Math.max(0, height - SHELL_TOP_BAR),
  };
}

/**
 * Makes HTML fullscreen (video/stage, YouTube, etc.) a native window
 * fullscreen. `fillWindow` is used for the main server views so the content
 * covers the shell chrome; child windows can just go fullscreen themselves.
 */
function bindHtmlFullscreen(
  webContents,
  window,
  { isActive = () => true, fillWindow = false, view = null } = {},
) {
  const enter = () => {
    if (!isActive()) return;
    if (fillWindow) htmlFullscreenView = view;
    if (window && !window.isDestroyed() && !window.isFullScreen())
      window.setFullScreen(true);
    if (fillWindow) updateContentBounds();
  };
  const leave = () => {
    if (!isActive()) return;
    if (fillWindow && htmlFullscreenView === view) {
      htmlFullscreenView = null;
      updateContentBounds();
    }
    if (window && !window.isDestroyed() && window.isFullScreen())
      window.setFullScreen(false);
  };
  webContents.on("enter-html-full-screen", enter);
  webContents.on("leave-html-full-screen", leave);
}

function showContentView(visible) {
  if (!contentView) return;
  contentView.setBounds(contentBounds());
  contentView.setVisible(Boolean(visible));
}

let contentBoundsTimer = null;
function scheduleContentBounds() {
  // Electron emits maximize/resize before the new content size is visible to
  // getContentSize() on some window managers. Reapply on the next turns.
  if (contentBoundsTimer) clearTimeout(contentBoundsTimer);
  contentBoundsTimer = setTimeout(() => {
    contentBoundsTimer = null;
    updateContentBounds();
  }, 50);
}

function updateContentBounds() {
  if (!contentView) return;
  contentView.setBounds(contentBounds());
  contentView.setVisible(metaFor(selectedViewId()).status === "online");
}

function contentWindowOpenHandler({ url, frameName }) {
  // The official account window is a normal browser window on the provider's
  // origin. It must not inherit the desktop preload: the third-party page
  // never gets the app bridge. It only talks back to the opener through
  // postMessage with the one-time code.
  if (
    frameName === "vertice-central-link" &&
    (url === "" || url === "about:blank" || /^https?:\/\//.test(url))
  )
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        title: "Vértice — conta oficial",
        width: 480,
        height: 720,
        minWidth: 360,
        minHeight: 480,
        backgroundColor: "#101312",
        autoHideMenuBar: true,
        webPreferences: {
          preload: join(currentDir, "link-preload.cjs"),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      },
    };
  if (frameName === "vertice-chat" && (url === "" || url === "about:blank"))
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        title: "Chat — Vértice",
        minWidth: 320,
        minHeight: 360,
        backgroundColor: "#171a19",
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      },
    };
  if (frameName === "vertice-palco" && (url === "" || url === "about:blank"))
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        title: "Stage — Vértice",
        minWidth: 360,
        minHeight: 240,
        backgroundColor: "#171a19",
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      },
    };
  if (
    frameName === "vertice-app" &&
    (url === "" ||
      url === "about:blank" ||
      /\/app-window\.html(?:[?#].*)?$/.test(url))
  )
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        title: "App — Vértice",
        width: 1080,
        height: 760,
        minWidth: 520,
        minHeight: 420,
        backgroundColor: "#101312",
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      },
    };
  if (url.startsWith("http")) shell.openExternal(url).catch(() => {});
  return { action: "deny" };
}

function ensureContentView(id, url) {
  if (!mainWindow) return null;
  const existing = contentViews.get(id);
  if (existing) return existing;
  const view = new WebContentsView({
    webPreferences: {
      preload: join(currentDir, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [`--vertice-version=${app.getVersion()}`],
      autoplayPolicy: "no-user-gesture-required",
      backgroundThrottling: false,
    },
  });
  contentViews.set(id, view);
  contentIds.set(view.webContents.id, id);
  bindHtmlFullscreen(view.webContents, mainWindow, {
    isActive: () => contentView === view,
    fillWindow: true,
    view,
  });
  contentMeta.set(id, {
    status: "loading",
    error: "",
    room: "",
    voice: false,
    failed: false,
    url,
    name: selectedEntry()?.name ?? "Local",
  });
  try {
    contentOrigins.add(new URL(url).origin);
  } catch {
    /* invalid addresses are handled when the view loads */
  }
  mainWindow.contentView.addChildView(view);
  view.setBackgroundColor("#101312");
  view.setBounds(contentBounds());
  view.setVisible(false);
  view.webContents.setWindowOpenHandler(contentWindowOpenHandler);
  view.webContents.on("did-finish-load", () => {
    const meta = metaFor(id);
    if (meta.failed) return;
    try {
      const origin = new URL(view.webContents.getURL()).origin;
      contentOrigins.add(origin);
      if (id === selectedViewId()) {
        appOrigin = origin;
        contentOrigin = origin;
      }
    } catch {
      /* keep the previous origin */
    }
    configureSession();
    const reveal = () => {
      if (view.webContents.isDestroyed()) return;
      setViewMeta(id, { status: "online", error: "", failed: false });
      if (id === selectedViewId() && mainWindow && !mainWindow.isDestroyed()) {
        contentView = view;
        updateContentBounds();
      }
      const pendingRoom = pendingRoomLinks.get(id);
      if (pendingRoom && id === selectedViewId()) {
        pendingRoomLinks.delete(id);
        // The page still has to mount React and its bridge listener.
        setTimeout(() => sendToView(id, "vertice:entrar-sala", pendingRoom), 300);
      }
    };
    // The child view paints white before its first frame. Keep the shell's
    // branded overlay on top for a moment so the content view is revealed
    // already showing the splash/login instead of a white rectangle.
    if (id === selectedViewId()) setTimeout(reveal, 250);
    else reveal();
  });
  view.webContents.on(
    "did-fail-load",
    (_event, code, description, failedUrl, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      setViewMeta(id, {
        status: "offline",
        error: description || `Could not open ${failedUrl}.`,
        room: "",
        url: failedUrl,
        failed: true,
      });
      if (id === selectedViewId()) updateContentBounds();
      log(`content ${id} failed to load: ${description} (${code}) ${failedUrl}`);
    },
  );
  view.webContents.on("preload-error", (_event, path, error) => {
    log(`content preload failed (${path}): ${error?.stack || error}`);
  });
  view.webContents.on("console-message", (...args) => {
    const event = args[0];
    const level = typeof event === "object" ? event.level : args[1];
    const text = typeof event === "object" ? event.message : args[2];
    const isError = level === "error" || level >= 2;
    if (isError) {
      console.error(`[page ${id}] ${text}`);
      writeLog("pagina", `[${id}:${level}] ${text}`);
    }
  });
  const recentReloads = [];
  view.webContents.on("render-process-gone", (_event, details) => {
    log(
      `content ${id} renderer exited: ${details?.reason}` +
        ` (exit ${details?.exitCode ?? "?"})`,
    );
    if (quitting || isSmokeTest) return;
    const now = Date.now();
    recentReloads.push(now);
    while (recentReloads.length && now - recentReloads[0] > 120_000)
      recentReloads.shift();
    if (recentReloads.length > 2) return;
    setTimeout(() => {
      if (!view.webContents.isDestroyed()) void view.webContents.reload();
    }, 800);
  });
  view.webContents.on("destroyed", () => {
    for (const [themeId, entry] of [...editorPreviews.entries()]) {
      if (entry.ownerId !== id) continue;
      editorPreviews.delete(themeId);
      broadcastToContent(
        "vertice:themes-preview",
        { themeId, css: null },
        view.webContents.id,
      );
    }
    contentIds.delete(view.webContents.id);
    contentViews.delete(id);
    contentMeta.delete(id);
    if (contentView === view) contentView = null;
    if (htmlFullscreenView === view) {
      htmlFullscreenView = null;
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen())
        mainWindow.setFullScreen(false);
      scheduleContentBounds();
    }
    if (captureOwner === id) captureOwner = null;
    broadcastShellState();
  });
  view.webContents.on("did-create-window", (appWindow, details) => {
    contentWindows.add(appWindow);
    appWindow.on("closed", () => contentWindows.delete(appWindow));
    bindHtmlFullscreen(appWindow.webContents, appWindow);
    if (details?.frameName === "vertice-central-link") {
      // The app window has no address bar: keep the official origin in the
      // native title and do not let the page replace it with a friendly name.
      appWindow.on("page-title-updated", (event) => event.preventDefault());
      const updateTitle = () => {
        try {
          const origin = new URL(appWindow.webContents.getURL()).origin;
          if (origin && origin !== "null")
            appWindow.setTitle(`Vértice — ${origin}`);
          appWindow.show();
          appWindow.focus();
        } catch {
          /* about:blank or a destroyed window */
        }
      };
      appWindow.webContents.on("did-navigate", updateTitle);
      appWindow.webContents.on("did-navigate-in-page", updateTitle);
    }
  });
  configureSession();
  return view;
}

function destroyContentView(id) {
  const view = contentViews.get(id);
  if (!view) return;
  contentViews.delete(id);
  contentIds.delete(view.webContents.id);
  contentMeta.delete(id);
  if (contentView === view) contentView = null;
  if (htmlFullscreenView === view) {
    htmlFullscreenView = null;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen())
      mainWindow.setFullScreen(false);
    scheduleContentBounds();
  }
  if (captureOwner === id) captureOwner = null;
  try {
    mainWindow?.contentView.removeChildView(view);
  } catch {
    /* the window may be closing */
  }
  try {
    view.webContents.close();
  } catch {
    /* already destroyed */
  }
}

// Active VPN room opened from the server rail. Each VPN entry gets its own
// room code; only one rail VPN is connected at a time.
let shellVpn = null;
let shellVpnStop = Promise.resolve();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shellVpnTunnelPort(id) {
  const saved = Number(readConfig()?.vpnTunnelPorts?.[id]);
  if (Number.isInteger(saved) && saved >= 1024 && saved <= 65535)
    return saved;
  return vpnTunnelPort(id);
}

function rememberShellVpnTunnelPort(id, port) {
  const raw = readConfig() ?? {};
  const current =
    raw.vpnTunnelPorts && typeof raw.vpnTunnelPorts === "object"
      ? { ...raw.vpnTunnelPorts }
      : {};
  if (Number(current[id]) === port) return;
  current[id] = port;
  writeConfig({ vpnTunnelPorts: current });
}

async function stopShellVpn() {
  const current = shellVpn;
  shellVpn = null;
  if (!current) {
    await shellVpnStop;
    return;
  }
  shellVpnStop = shellVpnStop.then(async () => {
    try {
      await current.tunnel?.close();
    } catch {
      /* listener already closed */
    }
    try {
      await ensureVpnAgent().disconnect(current.roomCode);
    } catch {
      /* already stopped */
    }
  });
  await shellVpnStop;
}

async function shellVpnRoom(roomCode) {
  const status = await ensureVpnAgent().status().catch(() => null);
  return {
    room: status?.rooms?.find((item) => item.room === roomCode) ?? null,
    error: status?.error ?? "",
  };
}

/**
 * Joins the local VPN room and waits for the host's virtual IP. The host
 * server is probed through the mesh before the content view opens it, so a
 * wrong address/password becomes a clear offline state instead of a blank page.
 *
 * The page is loaded through a loopback tunnel: the host serves plain HTTP on
 * its mesh IP, which Chromium treats as an insecure context (no microphone,
 * camera or screen capture). A 127.0.0.1 origin is secure and forwards the
 * same HTTP/WebSocket traffic to the host over the VPN.
 */
async function resolveShellVpnServer(entry) {
  const parsed = parseVpnAddress(entry.vpnAddress ?? entry.url);
  if (!parsed) throw new Error("Invalid VPN address.");
  const roomCode = `vpn:${parsed.address}`;
  if (shellVpn?.id === entry.id && shellVpn.url && shellVpn.targetUrl) {
    const { room } = await shellVpnRoom(roomCode);
    if (room && room.phase !== "error" && room.phase !== "stopped") {
      const check = await verifyServer(shellVpn.targetUrl, 4000);
      if (!check.error)
        return { pageUrl: shellVpn.url, targetUrl: shellVpn.targetUrl };
    }
    await stopShellVpn();
  }
  await stopShellVpn();
  await ensureVpnAgent().connect({
    roomCode,
    networkId: parsed.address,
    secret: entry.vpnPassword ?? "",
    capacity: 32,
    create: false,
  });
  const session = {
    id: entry.id,
    roomCode,
    url: null,
    targetUrl: null,
    tunnel: null,
  };
  shellVpn = session;
  const deadline = Date.now() + 60_000;
  let lastError = "";
  while (Date.now() < deadline) {
    if (shellVpn !== session) throw new Error("VPN connection was cancelled.");
    const { room, error } = await shellVpnRoom(roomCode);
    if (room?.phase === "error" || error)
      throw new Error(room?.error || error || "VPN connection failed.");
    const peer = room?.peers?.find(
      (item) => item.tag === parsed.tag && item.ip,
    );
    if (peer?.ip) {
      const targetUrl = `http://${peer.ip}:${parsed.port}`;
      const check = await verifyServer(targetUrl, 4000);
      if (!check.error) {
        const tunnel = await openVpnTunnel({
          host: peer.ip,
          port: parsed.port,
          preferredPort: shellVpnTunnelPort(entry.id),
        });
        if (shellVpn !== session) {
          await tunnel.close();
          throw new Error("VPN connection was cancelled.");
        }
        rememberShellVpnTunnelPort(entry.id, tunnel.port);
        session.targetUrl = targetUrl;
        session.tunnel = tunnel;
        session.url = tunnel.url;
        log(
          `vpn ${entry.name || parsed.address}: ${targetUrl} -> ${tunnel.url}`,
        );
        return { pageUrl: tunnel.url, targetUrl };
      }
      lastError = check.error || "unreachable";
    }
    await sleep(600);
  }
  throw new Error(lastError || "VPN connection timed out.");
}

let contentLoadSeq = 0;

async function loadContentView({ reload = false } = {}) {
  if (!mainWindow) return;
  const loadSeq = ++contentLoadSeq;
  const id = selectedViewId();
  const entry = selectedEntry();
  const previousFailed = Boolean(metaFor(id).failed);
  let vpnTarget = "";
  if (entry?.kind === "vpn") {
    // The rail opened a VPN room: join it, find the host through the mesh and
    // load the host's own Vértice server (a distinct origin, so its local
    // storage/themes/badges stay isolated from other servers). The load goes
    // through a loopback tunnel; the direct mesh URL is HTTP and Chromium
    // would hide the microphone API on that insecure origin.
    setViewMeta(id, {
      status: "loading",
      error: "",
      room: "",
      url: entry.url,
      name: entry.name,
      failed: false,
    });
    sendToShell("vertice:shell-content", metaFor(id));
    try {
      const resolved = await resolveShellVpnServer(entry);
      appUrl = resolved.pageUrl;
      vpnTarget = resolved.targetUrl;
    } catch (error) {
      if (loadSeq !== contentLoadSeq) return;
      setViewMeta(id, {
        status: "offline",
        error: String(error?.message ?? error),
        name: entry.name,
        url: "",
        failed: true,
      });
      syncActiveContent();
      return;
    }
    if (loadSeq !== contentLoadSeq) return;
    setViewMeta(id, {
      url: appUrl,
      resolvedUrl: appUrl,
      vpnTarget,
      name: entry.name,
      failed: false,
    });
  } else {
    if (entry) {
      appUrl = entry.url;
    } else {
      if (!server) await startEmbeddedServer();
      appUrl = server?.url ?? "";
    }
    await stopShellVpn();
    if (loadSeq !== contentLoadSeq) return;
  }
  if (!appUrl) {
    setViewMeta(id, {
      status: "offline",
      error: "No server available.",
      room: "",
    });
    syncActiveContent();
    return;
  }
  let origin;
  try {
    origin = new URL(appUrl).origin;
  } catch {
    setViewMeta(id, {
      status: "offline",
      error: "Invalid server address.",
      room: "",
    });
    syncActiveContent();
    return;
  }
  const view = ensureContentView(id, appUrl);
  if (!view) return;
  contentView = view;
  activeViewId = id;
  for (const [otherId, other] of contentViews) {
    if (otherId !== id) other.setVisible(false);
  }
  const loaded = view.webContents.getURL();
  const targetChanged =
    entry?.kind === "vpn" &&
    Boolean(metaFor(id).vpnTarget) &&
    metaFor(id).vpnTarget !== vpnTarget;
  if (
    shouldReloadContentView({
      reload: reload || targetChanged,
      failed: previousFailed || Boolean(metaFor(id).failed),
      loadedUrl: loaded,
      targetUrl: appUrl,
    })
  ) {
    appOrigin = origin;
    contentOrigin = origin;
    contentOrigins.add(origin);
    configureSession();
    setViewMeta(id, {
      status: "loading",
      error: "",
      room: "",
      url: appUrl,
      name: entry?.name ?? "Local",
      failed: false,
      ...(entry?.kind === "vpn" ? { vpnTarget } : {}),
    });
    view.setVisible(false);
    const targetUrl = new URL(appUrl);
    const pendingRoom = pendingRoomLinks.get(id);
    if (pendingRoom) {
      targetUrl.searchParams.set("sala", pendingRoom);
      pendingRoomLinks.delete(id);
    }
    if (process.env.VERTICE_TEST_SCRIPT)
      targetUrl.searchParams.set("teste", "1");
    const target = targetUrl.href;
    try {
      await view.webContents.loadURL(target);
    } catch (error) {
      if (loadSeq !== contentLoadSeq) return;
      setViewMeta(id, {
        status: "offline",
        error: String(error),
        url: appUrl,
        failed: true,
      });
    }
    if (loadSeq !== contentLoadSeq) return;
  } else {
    try {
      appOrigin = new URL(loaded).origin;
      contentOrigin = appOrigin;
    } catch {
      /* keep the previous origin */
    }
    configureSession();
    // The view was hidden while another server was selected and its meta was
    // moved to loading for the VPN resolve above. Reusing the already loaded
    // page must put it back online, otherwise the shell stays on "connecting".
    setViewMeta(id, {
      status: "online",
      error: "",
      failed: false,
      url: appUrl,
      name: entry?.name ?? "Local",
      ...(entry?.kind === "vpn"
        ? { resolvedUrl: appUrl, vpnTarget }
        : {}),
    });
  }
  contentStatus = { ...metaFor(id) };
  sendToShell("vertice:shell-content", contentStatus);
  updateContentBounds();
  broadcastShellState();
}

function persistSelection(id) {
  const state = configState();
  let selected = null;
  if (id && id !== "local") {
    const entry = state.servers.find(
      (item) => item.id === id || item.url === id,
    );
    if (!entry) return { error: "Server not found." };
    selected = entry.kind === "vpn" ? entry.id : entry.url;
  }
  writeConfig({
    // The legacy `server` field only knows HTTP origins.
    server: selected && !isVpnId(selected) ? selected : null,
    selected,
    servers: state.servers,
  });
  if (!selected || !isVpnId(selected)) void stopShellVpn();
  broadcastShellState();
  void loadContentView();
  return { state: shellState() };
}

async function addServerFromShell(input = {}) {
  const vpn = parseVpnAddress(input.url);
  if (vpn) {
    const state = configState();
    let entry = state.servers.find((item) => item.id === vpnId(vpn.address));
    if (!entry) {
      entry = vpnEntry(vpn.address, input.name, input.vpnPassword);
      if (!entry)
        return { error: translate("setup.invalidAddress", {}, currentLanguage) };
      state.servers.push(entry);
    } else {
      if (String(input.name ?? "").trim())
        entry.name = String(input.name).trim().slice(0, 40);
      if (input.vpnPassword !== undefined)
        entry.vpnPassword = String(input.vpnPassword ?? "").slice(0, 128);
    }
    writeConfig({
      servers: state.servers,
      // The legacy field only stores HTTP origins.
      server: null,
      selected: entry.id,
    });
    broadcastShellState();
    // Joining and probing the mesh can take a while; the rail/content state
    // already shows "connecting", so the add dialog does not need to block.
    void loadContentView();
    return { state: shellState(), server: entry };
  }

  if (/nuuvia\.vpn/i.test(String(input.url ?? "")))
    return { error: translate("setup.vpnInvalid", {}, currentLanguage) };
  const origin = normalizeServer(input.url);
  if (!origin)
    return { error: translate("setup.invalidAddress", {}, currentLanguage) };
  const verification = await verifyServer(origin);
  if (verification.error) return verification;
  const state = configState();
  let entry = state.servers.find((item) => item.url === origin);
  if (!entry) {
    entry = serverEntry(origin, input.name);
    if (!entry) return { error: translate("setup.invalidAddress", {}, currentLanguage) };
    state.servers.push(entry);
  } else if (String(input.name ?? "").trim()) {
    entry.name = String(input.name).trim().slice(0, 40);
  }
  writeConfig({
    servers: state.servers,
    server: origin,
    selected: origin,
  });
  broadcastShellState();
  await loadContentView();
  return { state: shellState(), server: entry };
}

async function updateServerFromShell(id, input = {}) {
  const state = configState();
  const current = state.servers.find(
    (entry) => entry.id === id || entry.url === id,
  );
  if (!current)
    return { error: translate("setup.serverNotFound", {}, currentLanguage) };

  const nextVpn = parseVpnAddress(input.url || current.url);
  if (current.kind === "vpn" || nextVpn) {
    if (current.kind !== "vpn" || !nextVpn)
      return { error: translate("setup.kindChange", {}, currentLanguage) };
    const addressChanged = nextVpn.address !== current.vpnAddress;
    const passwordChanged =
      input.vpnPassword !== undefined &&
      String(input.vpnPassword ?? "") !== current.vpnPassword;
    const updated = {
      ...current,
      id: vpnId(nextVpn.address),
      url: nextVpn.address,
      vpnAddress: nextVpn.address,
      vpnPassword:
        input.vpnPassword !== undefined
          ? String(input.vpnPassword ?? "").slice(0, 128)
          : current.vpnPassword,
      name:
        String(input.name ?? "").trim().slice(0, 40) || nextVpn.address,
    };
    const servers = state.servers.map((entry) =>
      entry === current ? updated : entry,
    );
    const wasSelected =
      state.selected === current.id || state.selected === current.url;
    const badges = { ...state.badges };
    const themes = { ...state.themes };
    if (addressChanged) {
      const moveKey = (record) => {
        if (!record || !(current.id in record)) return;
        record[updated.id] = record[current.id];
        delete record[current.id];
      };
      moveKey(badges);
      moveKey(themes);
      if (badgeCache) moveKey(badgeCache);
      if (themeCache) moveKey(themeCache);
      if (pendingRoomLinks.has(current.id)) {
        pendingRoomLinks.set(updated.id, pendingRoomLinks.get(current.id));
        pendingRoomLinks.delete(current.id);
      }
      destroyContentView(current.id);
      brandCache.delete(current.id);
    }
    if ((addressChanged || passwordChanged) && shellVpn?.id === current.id)
      await stopShellVpn();
    writeConfig({
      servers,
      badges,
      themes,
      ...(wasSelected ? { server: null, selected: updated.id } : {}),
    });
    broadcastShellState();
    if (wasSelected) await loadContentView();
    log(`updated VPN: ${current.url} -> ${updated.url}`);
    return { state: shellState(), server: updated };
  }

  if (/nuuvia\.vpn/i.test(String(input.url ?? "")))
    return { error: translate("setup.kindChange", {}, currentLanguage) };
  const origin = normalizeServer(input.url || current.url);
  if (!origin)
    return { error: translate("setup.invalidAddress", {}, currentLanguage) };
  if (
    origin !== current.url &&
    state.servers.some((entry) => entry.url === origin)
  )
    return { error: translate("setup.duplicate", {}, currentLanguage) };

  const changedUrl = origin !== current.url;
  if (changedUrl) {
    const verification = await verifyServer(origin);
    if (verification.error) return verification;
  }

  const name =
    String(input.name ?? "")
      .trim()
      .slice(0, 40) || new URL(origin).hostname.replace(/^www\./i, "");
  const updated = { ...current, id: origin, url: origin, name };
  const servers = state.servers.map((entry) =>
    entry === current ? updated : entry,
  );
  const wasSelected = state.selected === current.url;
  const badges = { ...state.badges };
  const themes = { ...state.themes };

  // The id is the origin, so a new address is a new key for everything the
  // shell caches per server. Move what can be moved and drop the old view; the
  // selected server is loaded again below.
  const moveKey = (record) => {
    if (!record || !(current.id in record)) return;
    record[origin] = record[current.id];
    delete record[current.id];
  };
  if (changedUrl) {
    moveKey(badges);
    moveKey(themes);
    if (badgeCache) moveKey(badgeCache);
    if (themeCache) moveKey(themeCache);
    if (pendingRoomLinks.has(current.id)) {
      pendingRoomLinks.set(origin, pendingRoomLinks.get(current.id));
      pendingRoomLinks.delete(current.id);
    }
    destroyContentView(current.id);
  }

  writeConfig({
    servers,
    badges,
    themes,
    ...(wasSelected ? { server: origin, selected: origin } : {}),
  });
  broadcastShellState();
  if (wasSelected) await loadContentView();
  log(`updated server: ${current.url} -> ${origin}`);
  return { state: shellState(), server: updated };
}

function showServerMenu(id, language, rawName = "") {
  if (!mainWindow || mainWindow.isDestroyed()) return { error: "no window" };
  const state = configState();
  const entry = state.servers.find(
    (item) => item.id === id || item.url === id,
  );
  if (!entry)
    return { error: translate("setup.serverNotFound", {}, currentLanguage) };
  const lang = normalizeLanguage(language) ?? currentLanguage;
  const name =
    String(rawName ?? "").trim().slice(0, 80) || entry.name || entry.url;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (action) => {
      if (settled) return;
      settled = true;
      resolve({ action });
    };
    const menu = Menu.buildFromTemplate([
      { label: name, enabled: false },
      { type: "separator" },
      {
        label: translate("shell.editServer", {}, lang),
        click: () => finish("edit"),
      },
      {
        label: translate("shell.removeServer", {}, lang),
        click: () => finish("remove"),
      },
    ]);
    try {
      menu.popup({
        window: mainWindow,
        callback: () => finish(null),
      });
    } catch (error) {
      finish(null);
      console.error(`[shell] server menu: ${error.message}`);
    }
  });
}

function deliverPendingRoom(id) {
  const room = pendingRoomLinks.get(id);
  const view = contentViews.get(id);
  if (
    room &&
    view &&
    !view.webContents.isLoading() &&
    metaFor(id).status === "online"
  ) {
    pendingRoomLinks.delete(id);
    setTimeout(() => sendToView(id, "vertice:entrar-sala", room), 50);
  }
}

/**
 * Opens a vertice:// link. The normal flow (login, password, offline server)
 * still applies; this only picks the server and leaves the room request ready.
 */
async function handleDeepLink(link) {
  if (!link?.server) return;
  const vpn = parseVpnAddress(link.server);
  if (vpn) {
    const id = vpnId(vpn.address);
    if (link.room) pendingRoomLinks.set(id, link.room);
    const added = await addServerFromShell({
      url: vpn.address,
      ...(typeof link.vpnPassword === "string"
        ? { vpnPassword: link.vpnPassword }
        : {}),
    });
    if (added.error) {
      pendingRoomLinks.delete(id);
      console.error(`[vertice] deep link server: ${added.error}`);
      dialog.showErrorBox("Vértice", added.error);
      return;
    }
    showWindow();
    deliverPendingRoom(id);
    return;
  }

  const origin = normalizeServer(link.server);
  if (!origin) return;
  const local = Boolean(server && origin === normalizeServer(server.url));
  const id = local ? "local" : origin;
  if (link.room) pendingRoomLinks.set(id, link.room);

  if (local) {
    persistSelection(null);
  } else {
    const state = configState();
    if (state.servers.some((entry) => entry.url === origin)) {
      persistSelection(origin);
    } else {
      const added = await addServerFromShell({ url: origin });
      if (added.error) {
        pendingRoomLinks.delete(id);
        console.error(`[vertice] deep link server: ${added.error}`);
        dialog.showErrorBox("Vértice", added.error);
        return;
      }
    }
  }
  showWindow();
  deliverPendingRoom(id);
}

function removeServerFromShell(id) {
  const state = configState();
  const servers = state.servers.filter(
    (entry) => entry.id !== id && entry.url !== id,
  );
  const removingSelected =
    state.selected === id ||
    state.servers.some(
      (entry) => (entry.id === id || entry.url === id) && entry.url === state.selected,
    );
  const badges = { ...state.badges };
  const themes = { ...state.themes };
  delete badges[id];
  delete themes[id];
  if (badgeCache) delete badgeCache[id];
  if (themeCache) delete themeCache[id];
  brandCache.delete(id);
  const removed = state.servers.find(
    (entry) => entry.id === id || entry.url === id,
  );
  if (removed) brandCache.delete(removed.url);
  if (removingSelected && removed?.kind === "vpn") void stopShellVpn();
  if (shellVpn?.id === id) void stopShellVpn();
  writeConfig({
    servers,
    badges,
    themes,
    ...(removingSelected ? { server: null, selected: null } : {}),
  });
  destroyContentView(id);
  broadcastShellState();
  if (removingSelected) void loadContentView();
  return { state: shellState() };
}

function flushShellCache() {
  if (shellCacheTimer) {
    clearTimeout(shellCacheTimer);
    shellCacheTimer = null;
  }
  const badges = badgeCache;
  const themes = themeCache;
  badgeCache = null;
  themeCache = null;
  if (badges || themes) {
    const state = configState();
    writeConfig({
      badges: badges ?? state.badges,
      themes: themes ?? state.themes,
    });
  }
}

function scheduleShellCacheWrite() {
  if (shellCacheTimer) clearTimeout(shellCacheTimer);
  shellCacheTimer = setTimeout(flushShellCache, 400);
}

function saveBadge(count, id = configuredServer() ?? "local") {
  const value = Math.max(0, Math.min(9999, Math.round(Number(count) || 0)));
  badgeCache = {
    ...(badgeCache ?? configState().badges),
    [id]: value,
  };
  broadcastShellState();
  scheduleShellCacheWrite();
}

function saveThemeCache(palette, id = configuredServer() ?? "local") {
  if (!palette || typeof palette !== "object") return;
  themeCache = {
    ...(themeCache ?? configState().themes),
    [id]: palette,
  };
  if (id === selectedViewId()) sendToShell("vertice:shell-theme", palette);
  scheduleShellCacheWrite();
}

/** Swaps the native tray/taskbar images to the selected view's theme. */
function applyBrand(id = selectedViewId()) {
  const brand = brandCache.get(id);
  if (!brand) return;
  if (tray && brand.tray && !brand.tray.isEmpty()) tray.setImage(brand.tray);
  if (mainWindow && !mainWindow.isDestroyed() && brand.window && !brand.window.isEmpty()) {
    windowIcon = brand.window;
    mainWindow.setIcon(brand.window);
  }
}

const secure = Boolean(process.env.HTTPS_KEY && process.env.HTTPS_CERT);
const isDev =
  !app.isPackaged ||
  process.argv.includes("--dev") ||
  process.env.NODE_ENV === "development";
const isSmokeTest = process.env.VERTICE_SMOKE === "1";

let server = null;
let vpnAgent = null;
let appUrl = "";
let appOrigin = "";
let contentOrigin = "";
let mainWindow = null;
let contentView = null;
// Content view currently in HTML fullscreen. In that state it covers the
// shell's rail/top bar instead of being limited to the content rectangle.
let htmlFullscreenView = null;
let contentStatus = { status: "loading", error: "" };
const contentViews = new Map();
const contentMeta = new Map();
// Room requested by a vertice:// link while its server view is still loading.
const pendingRoomLinks = new Map();
const contentIds = new Map();
/** Latest unsaved CSS preview per theme while the VS Code session is open. */
const editorPreviews = new Map();
const contentWindows = new Set();
const contentOrigins = new Set();
let activeViewId = null;
let captureOwner = null;
let shellReady = false;
let shellCacheTimer = null;
let badgeCache = null;
let themeCache = null;
// Themed native images per server view. Kept in memory only: nativeImage is
// not serializable to the config file, and the renderer resends it on load.
const brandCache = new Map();
// The configured server did not answer the startup handshake. Instead of
// leaving a blank window while Chromium times out, the setup screen opens
// with the reason and the way out (retry, another address, this machine).
let serverFailure = null;
// Starts only in the packaged app; in development the interface explains why.
let updater = null;
let unavailableReason = app.isPackaged ? null : "desenvolvimento";
// Closing the window only hides it in the tray; `quitting` marks the actual
// shutdown (Quit from the tray, system logout), when it really closes.
let tray = null;
let quitting = false;
// Keeps the app running (and WebRTC alive) while the window is hidden in the tray.
let backgroundBlocker = null;
const FRAMELESS = process.platform !== "darwin";

// Window icon (taskbar, alt-tab). The packages' one comes from build/icon.png;
// both are generated from client/public/brand.svg by `npm run icons`.
let windowIcon;
const getWindowIcon = () =>
  (windowIcon ??= nativeImage.createFromBuffer(
    readFileSync(join(currentDir, "window-icon.png")),
  ));
// Source chosen in the app selector, read by the getDisplayMedia handler.
let pendingCapture = null;
// Sources from the last selector listing: avoids a second (slow) scan
// when responding to getDisplayMedia.
let cachedSources = [];

// One window per machine: the second run only focuses the one already open.
if (!app.requestSingleInstanceLock()) app.exit(0);

// vertice:// links: open/add the server and, when present, join the room.
// The OS registration comes from electron-builder's `protocols` entry; this
// call also asks xdg-settings/GNOME to make the app the default handler.
if (app.isPackaged) app.setAsDefaultProtocolClient("vertice");
let pendingDeepLink = deepLinkFromArgv(process.argv);
app.on("open-url", (event, url) => {
  event.preventDefault();
  const link = parseVerticeLink(url);
  if (!link) return;
  if (app.isReady() && mainWindow) {
    showWindow();
    void handleDeepLink(link);
  } else {
    pendingDeepLink = link;
  }
});

// Chromium only grants microphone and screen capture in a secure context. A
// home server at http://network-ip is not considered secure, and without this the
// app would open with audio simply nonexistent, with no explanation.
//
// The list has to include every saved server, not only the selected one: the
// rail can switch to another HTTP server after startup, and a Chromium
// command-line switch cannot be changed later.
const insecureOrigins = (() => {
  const origins = new Set();
  const add = (value) => {
    const origin = normalizeServer(value);
    if (!origin || origin.startsWith("https://")) return;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin)) return;
    origins.add(origin);
  };
  add(configuredServer());
  for (const server of configState().servers) {
    // VPN entries resolve to a mesh IP whose page is loaded through the
    // loopback tunnel; the `.nuuvia.vpn` name itself is not an HTTP server.
    if (server.kind !== "vpn") add(server.url);
  }
  return [...origins];
})();
const insecureServer = (() => {
  const selected = configuredServer();
  return selected && insecureOrigins.includes(selected) ? selected : null;
})();

if (insecureOrigins.length) {
  app.commandLine.appendSwitch(
    "unsafely-treat-insecure-origin-as-secure",
    insecureOrigins.join(","),
  );
}

if (process.platform === "linux") {
  // Native screen capture via portal/PipeWire only works under Wayland.
  if (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === "wayland") {
    // PipeWire for screen capture; GlobalShortcutsPortal lets Electron's
    // exclusive shortcuts reach GNOME/KDE on Wayland (no program can read
    // other programs' keys there, so the passive libuiohook path is disabled).
    app.commandLine.appendSwitch(
      "enable-features",
      "WebRTCPipeWireCapturer,GlobalShortcutsPortal",
    );
    app.commandLine.appendSwitch("ozone-platform-hint", "auto");
  }
}

const LOG_LIMIT = 2 * 1024 * 1024;
let logsFolder = null;

/** Appends one line to userData/logs/<name>.log, rotating once at 2 MB. */
function writeLog(name, line) {
  try {
    if (!logsFolder) logsFolder = join(app.getPath("userData"), "logs");
    mkdirSync(logsFolder, { recursive: true });
    const file = join(logsFolder, `${name}.log`);
    try {
      if (statSync(file).size > LOG_LIMIT)
        renameSync(file, `${file}.1`);
    } catch {
      /* first write */
    }
    appendFileSync(file, `${new Date().toISOString()} ${line}\n`, "utf8");
  } catch {
    /* diagnostics must never break the app */
  }
}

function log(message) {
  const line = `[vertice] ${message}`;
  console.log(line);
  writeLog("vertice", line);
}

process.on("uncaughtException", (error) => {
  log(`uncaughtException: ${error?.stack || error}`);
});
process.on("unhandledRejection", (reason) => {
  log(`unhandledRejection: ${reason?.stack || String(reason)}`);
});
app.on("child-process-gone", (_event, details) => {
  log(
    `child process exited: ${details?.type} ${details?.reason}` +
      ` (exit ${details?.exitCode ?? "?"})`,
  );
});

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    const finish = (value) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(1000);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

async function startEmbeddedServer() {
  server = await startVerticeServer({
    port: requestedPort,
    // The local VPN makes the host's embedded server reachable through the
    // TAP; bind all interfaces explicitly (IPv4) instead of relying on Node's
    // platform default.
    host: "0.0.0.0",
    fallbackToFreePort: true,
    // The desktop app is always local: even if the environment has DATABASE_URL,
    // persistent accounts and roles must not turn on by themselves here.
    auth: "local",
    // Chat (database and files) of the embedded server stays with the app's data,
    // not in the folder where it was opened.
    chat: { dataDir: join(app.getPath("userData"), "chat") },
  });
  return server;
}

async function resolveServer() {
  // The shell itself is always local: it serves the rail and the Local item,
  // even when the selected server is remote.
  if (!server) await startEmbeddedServer();
  const entry = selectedEntry();
  appUrl = entry?.url ?? server.url;
  try {
    appOrigin = new URL(appUrl).origin;
    contentOrigin = appOrigin;
  } catch {
    appUrl = server.url;
    appOrigin = new URL(appUrl).origin;
    contentOrigin = appOrigin;
  }
  if (entry) log(`shell at ${server.url}`);
  // The end-to-end scripts and the legacy setup screen look for this line.
  log(`server at ${appUrl}`);
  if (entry && insecureServer)
    console.warn(
      `[vertice] warning: ${appUrl} does not use HTTPS. The microphone was allowed` +
        " for this address, but signaling (including account passwords)" +
        " travels unencrypted. Use HTTPS outside your local network.",
    );
}

async function stopServer() {
  if (!server) return;
  const closing = server.close();
  server = null;
  await closing;
}

function configureSession() {
  const media = new Set([
    "media",
    "display-capture",
    "audioCapture",
    "videoCapture",
    "clipboard-read",
    "clipboard-sanitized-write",
    "fullscreen",
    "pointerLock",
  ]);
  // Chromium sends the origin sometimes with a trailing slash, sometimes empty (with the real value
  // in `details`). Comparing the raw string rejected the app itself, and without the
  // permission granted the renderer sees no audio device at all.
  const fromApp = (contents, ...candidates) => {
    // Every server view is trusted for media, including the hidden ones: a
    // call must keep its microphone while the person browses another server.
    if (contents && contentIds.has(contents.id)) return true;
    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        if (contentOrigins.has(new URL(candidate).origin)) return true;
      } catch {
        /* value is not a URL: try the next one */
      }
    }
    return false;
  };

  // Microphone, screen and clipboard granted only to the app's server views.
  session.defaultSession.setPermissionRequestHandler(
    (contents, permission, callback) =>
      callback(media.has(permission) && fromApp(contents, contents.getURL())),
  );
  session.defaultSession.setPermissionCheckHandler(
    (contents, permission, origin, details) =>
      media.has(permission) &&
      fromApp(
        contents,
        origin,
        details?.securityOrigin,
        details?.embeddingOrigin,
        details?.requestingUrl,
        contents?.getURL(),
      ),
  );

  session.defaultSession.setDisplayMediaRequestHandler(
    async (request, callback) => {
      // If this callback is not called, the renderer's getDisplayMedia hangs
      // forever and sharing gets stuck with no error at all.
      log(`capture requested (source ${pendingCapture?.sourceId || "default"})`);
      let responded = false;
      const respond = (response) => {
        if (responded) return;
        responded = true;
        callback(response);
      };
      const giveUp = setTimeout(() => {
        console.error("[vertice] could not list screens in time.");
        respond({});
      }, 8000);
      try {
        const chosen = cachedSources.find(
          (item) => item.id === pendingCapture?.sourceId,
        );
        const sources = chosen
          ? [chosen]
          : await desktopCapturer.getSources({
              types: ["screen", "window"],
              thumbnailSize: { width: 0, height: 0 },
            });
        // The app selector already said what to share; without it, fall back to the main screen.
        const source =
          sources.find((item) => item.id === pendingCapture?.sourceId) ||
          sources.find((item) => item.id.startsWith("screen")) ||
          sources[0];
        if (!source) return respond({});
        // System audio over loopback exists only on Windows; on Linux it
        // comes from a virtual source captured separately by the renderer.
        const wantsAudio = pendingCapture
          ? pendingCapture.withSystemAudio
          : request.audioRequested;
        const audio =
          wantsAudio && pendingCapture?.windowsLoopback ? "loopback" : undefined;
        const hasAudio = Boolean(
          audio || (wantsAudio && pendingCapture?.processLoopback),
        );
        log(`capture delivered: ${source.name}${hasAudio ? " with audio" : ""}`);
        respond(audio ? { video: source, audio } : { video: source });
      } catch (error) {
        console.error("[vertice] screen capture failed:", error);
        respond({});
      } finally {
        clearTimeout(giveUp);
      }
    },
  );
}

function fromAppWindow(event) {
  // Any server client view may use the desktop bridge, not only the selected
  // one: a voice call in another server stays connected in the background.
  return Boolean(event?.sender && contentIds.has(event.sender.id));
}

/**
 * Local theme library: metadata, assets and per-user preferences in userData.
 * The page talks to it through the preload bridge; rendering reads assets from
 * the `vertice-tema://asset/<id>` scheme below.
 */
function registerEditorBridgeIpc() {
  if (editorBridgeIpcRegistered) return;
  editorBridgeIpcRegistered = true;
  const handle = (channel, task) => {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!fromAppWindow(event)) throw new Error("unauthorized origin");
      if (!editorBridge) throw new Error("Ponte do editor indisponível.");
      return task(event, ...args);
    });
  };
  handle("vertice:editor-info", () => ({ url: editorBridgeUrl }));
  handle("vertice:editor-pending", (event, waitMs) => {
    // Only the currently selected server view accepts extension-initiated
    // sessions (new, duplicate, list, rename…), avoiding races between the
    // other background views kept alive by Electron.
    const viewId = contentIds.get(event.sender.id);
    if (viewId !== selectedViewId()) return Promise.resolve([]);
    return editorBridge.waitForPending(waitMs, (finish) => {
      event.sender.once("destroyed", finish);
      return () => event.sender.removeListener("destroyed", finish);
    });
  });
  handle("vertice:editor-previews", () =>
    [...editorPreviews.entries()].map(([themeId, entry]) => ({
      themeId,
      css: entry.css,
    })),
  );
  handle("vertice:editor-preview", (event, themeId, css) => {
    const id = String(themeId ?? "").trim();
    if (!id) return { ok: false };
    const ownerId = contentIds.get(event.sender.id) ?? null;
    if (css === null || css === undefined) {
      editorPreviews.delete(id);
      broadcastToContent(
        "vertice:themes-preview",
        { themeId: id, css: null },
        event.sender.id,
      );
      return { ok: true };
    }
    const value = String(css);
    editorPreviews.set(id, { css: value, ownerId });
    broadcastToContent(
      "vertice:themes-preview",
      { themeId: id, css: value },
      event.sender.id,
    );
    return { ok: true };
  });
  handle("vertice:editor-create", (_event, input) =>
    editorBridge.createSession(input),
  );
  handle("vertice:editor-snapshot", (_event, session) =>
    editorBridge.getSnapshot(session),
  );
  handle("vertice:editor-attach", (_event, session) =>
    editorBridge.attach(session, "app"),
  );
  handle("vertice:editor-post", (_event, session, payload) =>
    editorBridge.postEvent(session, { from: "app", ...(payload ?? {}) }),
  );
  handle("vertice:editor-events", (event, session, options = {}) =>
    editorBridge.waitForEvents(
      session,
      { role: "app", ...options },
      (finish) => {
        event.sender.once("destroyed", finish);
        return () => event.sender.removeListener("destroyed", finish);
      },
    ),
  );
  handle("vertice:editor-close", (_event, session) =>
    editorBridge.close(session),
  );
}

async function startEditorBridgeService() {
  if (editorBridge) return;
  editorBridge = createEditorBridge({
    log: { error: (tag, message) => log(`[${tag}] ${message}`) },
  });
  registerEditorBridgeIpc();
  const configured = Number(process.env.VERTICE_EDITOR_BRIDGE_PORT);
  try {
    editorBridgeHttp = await startEditorBridgeServer(editorBridge, {
      port:
        Number.isInteger(configured) && configured >= 0
          ? configured
          : undefined,
      fallbackPorts: 10,
      log: (message) => log(message),
    });
    editorBridgeUrl = editorBridgeHttp.url;
    log(`editor bridge at ${editorBridgeUrl}`);
  } catch (error) {
    editorBridgeUrl = "";
    log(`editor bridge unavailable: ${error?.message || error}`);
  }
}

function stopEditorBridgeService() {
  if (editorBridgeStopping) return editorBridgeStopping;
  editorBridgeStopping = (async () => {
    const http = editorBridgeHttp;
    editorBridgeHttp = null;
    editorBridgeUrl = "";
    const bridge = editorBridge;
    editorBridge = null;
    bridge?.closeAll();
    if (http) await http.close();
    editorBridgeStopping = null;
  })();
  return editorBridgeStopping;
}

function registerThemeLibrary() {
  themeLibrary = createThemeLibrary({
    folder: join(app.getPath("userData"), "themes"),
  });

  const handle = (channel, task) => {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!fromAppWindow(event)) throw new Error("unauthorized origin");
      return task(...args);
    });
  };

  handle("vertice:themes-local-load", () => themeLibrary.loadLibrary());
  ipcMain.handle("vertice:themes-local-save", async (event, library) => {
    if (!fromAppWindow(event)) throw new Error("unauthorized origin");
    const saved = await themeLibrary.saveLibrary(library);
    // Any committed library change supersedes live drafts and must reach the
    // other server views that keep the same local theme applied.
    editorPreviews.clear();
    broadcastToContent(
      "vertice:themes-library-changed",
      { at: Date.now() },
      event.sender.id,
    );
    return saved;
  });
  handle("vertice:themes-local-save-asset", (input) =>
    themeLibrary.saveAsset(input),
  );
  handle("vertice:themes-local-read-asset", (id) =>
    themeLibrary.readAsset(id),
  );
  handle("vertice:themes-local-delete-asset", (id) =>
    themeLibrary.deleteAsset(id),
  );
  handle("vertice:themes-local-load-preferences", (scope) =>
    themeLibrary.loadPreferences(scope),
  );
  handle("vertice:themes-local-save-preferences", (scope, value) =>
    themeLibrary.savePreferences(scope, value),
  );
  handle("vertice:themes-local-migration-state", () =>
    themeLibrary.migrationState(),
  );
  handle("vertice:themes-local-mark-migrated", (version) =>
    themeLibrary.markMigrated(version),
  );

  protocol.handle("vertice-tema", async (request) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD")
        return new Response(null, {
          status: 405,
          headers: { Allow: "GET, HEAD" },
        });
      const url = new URL(request.url);
      if (url.host !== "asset")
        return new Response(null, { status: 404 });
      const id = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
      const opened = await themeLibrary.openAsset(
        id,
        request.headers.get("range"),
      );
      if (!opened) return new Response(null, { status: 404 });
      const headers = {
        "Content-Type": opened.mime || "application/octet-stream",
        "Accept-Ranges": "bytes",
        "Access-Control-Allow-Origin": "*",
        "Cross-Origin-Resource-Policy": "cross-origin",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      };
      if (opened.status === 416) {
        headers["Content-Range"] = `bytes */${opened.size}`;
        return new Response(null, { status: 416, headers });
      }
      if (opened.status === 206)
        headers["Content-Range"] =
          `bytes ${opened.start}-${opened.end}/${opened.size}`;
      headers["Content-Length"] = String(opened.bytes.length);
      return new Response(request.method === "HEAD" ? null : opened.bytes, {
        status: opened.status,
        headers,
      });
    } catch (error) {
      log(`theme asset failed: ${error?.message || error}`);
      return new Response(null, { status: 500 });
    }
  });
}

// Global shortcuts requested by the page. The format is Electron's
// "accelerator"; validation repeats the page's, because nothing coming from
// there is trusted (rules and tests in desktop/shortcuts.js).
//
// The preferred path only LISTENS to the keyboard (libuiohook): the key goes to
// the focused program — with M bound to mute, M keeps typing M — and the
// action happens alongside. globalShortcut, by contrast, takes the key from the whole
// system; it remains only for when listening does not start (Wayland, missing library).
const SHORTCUT_ACTIONS = new Set(["microfone", "som", "audio"]);
const registeredShortcuts = new Set();
let passiveListener;

const shortcutsFile = () => join(app.getPath("userData"), "shortcuts.json");

function readGlobalShortcuts() {
  try {
    const raw = JSON.parse(readFileSync(shortcutsFile(), "utf8"));
    if (!raw || typeof raw !== "object") return null;
    const value = {};
    for (const action of SHORTCUT_ACTIONS) {
      const shortcut = raw[action];
      if (shortcut === null || typeof shortcut === "string")
        value[action] = shortcut;
    }
    return Object.keys(value).length ? value : null;
  } catch {
    /* first run or invalid file: the page migrates its local map */
    return null;
  }
}

function writeGlobalShortcuts(bindings) {
  const value = {};
  for (const action of SHORTCUT_ACTIONS) {
    const shortcut = bindings?.[action];
    if (shortcut === null || typeof shortcut === "string")
      value[action] = shortcut;
  }
  const file = shortcutsFile();
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temporary, file);
}

function broadcastGlobalShortcuts(bindings) {
  for (const view of contentViews.values()) {
    if (!view.webContents.isDestroyed())
      view.webContents.send("vertice:atalhos-globais", bindings);
  }
}

const PREFERENCE_LANGUAGES = new Set(["pt", "en", "es"]);
// Audio-panel choices whose values live in localStorage in the renderer. The
// key names are the same STORAGE keys the client uses.
const AUDIO_PREFERENCE_KEYS = new Set([
  "vertice-ganho-microfone",
  "vertice-sensibilidade",
  "vertice-microfone",
  "vertice-microfone-modo",
  "vertice-dispositivo-microfone",
  "vertice-dispositivo-saida",
  "vertice-volume-geral",
  "vertice-volume-dos-efeitos",
  "vertice-avisos-sonoros",
  "vertice-receive-shake",
  "vertice-protecao-retorno",
]);
const preferencesFile = () => join(app.getPath("userData"), "preferences.json");

function readGlobalPreferences() {
  try {
    const raw = JSON.parse(readFileSync(preferencesFile(), "utf8"));
    if (!raw || typeof raw !== "object") return null;
    const value = {};
    if (PREFERENCE_LANGUAGES.has(raw.language)) value.language = raw.language;
    if (typeof raw.notifications === "boolean")
      value.notifications = raw.notifications;
    if (typeof raw.notificationSound === "boolean")
      value.notificationSound = raw.notificationSound;
    if (typeof raw.vpnFirewall === "string" && raw.vpnFirewall.trim())
      value.vpnFirewall = raw.vpnFirewall.trim().slice(0, 4096);
    if (typeof raw.whatsNewSeen === "string" && raw.whatsNewSeen.trim())
      value.whatsNewSeen = raw.whatsNewSeen.trim().slice(0, 40);
    if (raw.audio && typeof raw.audio === "object") {
      const audio = {};
      for (const [key, entry] of Object.entries(raw.audio)) {
        if (!AUDIO_PREFERENCE_KEYS.has(key)) continue;
        if (typeof entry === "string" || entry === null) audio[key] = entry;
      }
      if (Object.keys(audio).length) value.audio = audio;
    }
    return Object.keys(value).length ? value : null;
  } catch {
    /* first run or invalid file: the page migrates its local values */
    return null;
  }
}

function writeGlobalPreferences(change) {
  const next = { ...(readGlobalPreferences() ?? {}) };
  if (PREFERENCE_LANGUAGES.has(change?.language))
    next.language = change.language;
  if (typeof change?.notifications === "boolean")
    next.notifications = change.notifications;
  if (typeof change?.notificationSound === "boolean")
    next.notificationSound = change.notificationSound;
  if (typeof change?.vpnFirewall === "string" && change.vpnFirewall.trim())
    next.vpnFirewall = change.vpnFirewall.trim().slice(0, 4096);
  if (typeof change?.whatsNewSeen === "string" && change.whatsNewSeen.trim())
    next.whatsNewSeen = change.whatsNewSeen.trim().slice(0, 40);
  if (change?.audio && typeof change.audio === "object") {
    const audio = { ...(next.audio ?? {}) };
    for (const [key, entry] of Object.entries(change.audio)) {
      if (!AUDIO_PREFERENCE_KEYS.has(key)) continue;
      if (entry === null) delete audio[key];
      else if (typeof entry === "string") audio[key] = entry;
    }
    if (Object.keys(audio).length) next.audio = audio;
    else delete next.audio;
  }
  const file = preferencesFile();
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`);
  renameSync(temporary, file);
  return next;
}

function broadcastGlobalPreferences(preferences) {
  for (const view of contentViews.values()) {
    if (!view.webContents.isDestroyed())
      view.webContents.send("vertice:preferencias-globais", preferences);
  }
}

function getPassiveListener() {
  if (passiveListener !== undefined) return passiveListener;
  passiveListener = null;
  // On Wayland no program sees other programs' keys.
  if (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === "wayland") {
    log("shortcuts: Wayland session, using exclusive system shortcuts");
    return passiveListener;
  }
  try {
    const { uIOhook } = createRequire(import.meta.url)("uiohook-napi");
    passiveListener = createPassiveListener({
      keyboard: uIOhook,
      onTrigger: (action) => sendShortcut(action),
    });
    uIOhook.start();
    app.on("will-quit", () => uIOhook.stop());
    log("shortcuts: passive keyboard listening active");
  } catch (failure) {
    passiveListener = null;
    // uiohook-napi 1.5.5 ships an x64 binary inside prebuilds/linux-arm64, so
    // the native addon cannot load on ARM64. Exclusive shortcuts still work on
    // X11; Wayland already used them. Say why instead of a cryptic ELF error.
    const detalhe =
      process.platform === "linux" && process.arch === "arm64"
        ? " (uiohook-napi não publica binário arm64 correto)"
        : "";
    log(
      `shortcuts: passive listening unavailable${detalhe} (${failure.message}); using exclusive shortcuts`,
    );
  }
  return passiveListener;
}

function registerShortcuts(bindings) {
  const requested = Object.fromEntries(
    Object.entries(bindings ?? {}).filter(([action]) => SHORTCUT_ACTIONS.has(action)),
  );
  const passive = getPassiveListener();
  if (passive) return passive.apply(requested);

  for (const shortcut of registeredShortcuts) globalShortcut.unregister(shortcut);
  registeredShortcuts.clear();
  const rejected = {};
  for (const [action, shortcut] of Object.entries(requested)) {
    if (shortcut === null) continue;
    if (!isValidGlobalShortcut(shortcut)) {
      rejected[action] = translate("shortcuts.invalid", {}, currentLanguage);
      continue;
    }
    // False when another program (or the system) already uses the combination.
    const accepted = globalShortcut.register(shortcut, () =>
      sendShortcut(action),
    );
    if (accepted) registeredShortcuts.add(shortcut);
    else rejected[action] = translate("shortcuts.inUse", {}, currentLanguage);
  }
  return { recusados: rejected };
}

function ensureVpnAgent() {
  if (!vpnAgent) {
    vpnAgent = createVpnAgent({
      app,
      log: (line) => writeLog("vpn", line),
      onSpawn: (pid) => sessionJob.track(pid),
    });
    vpnAgent.onEvent((event) => {
      if (mainWindow && !mainWindow.isDestroyed())
        contentView?.webContents.send("vertice:vpn-event", event);
    });
  }
  return vpnAgent;
}

function registerBridge() {
  // Used by the first-run screen and the app settings.
  ipcMain.handle("vertice:definir-servidor", async (event, raw) => {
    // Only the initial setup screen or the app window change this.
    const fromSetupWindow =
      serverChoice?.window?.webContents === event.sender;
    if (!fromSetupWindow && !fromAppWindow(event))
      return { error: "unauthorized origin" };

    if (fromSetupWindow) {
      const result = await saveServer(raw).catch((error) => ({
        error: error.message,
      }));
      if (result.error) return result;
      // The person closed the setup window while the check was running: there
      // is nowhere to deliver the result, and this must not be mistaken for a
      // settings change.
      if (!serverChoice) return result;
      // First run: continues the normal flow with the choice made.
      const { resolve, window } = serverChoice;
      serverChoice = null;
      window.destroy();
      resolve(true);
      return result;
    }
    // Old clients still call this from the account tab. In the shell it means
    // "add/select this server", not "restart the whole app".
    if (raw === null || raw === "") return persistSelection(null);
    const added = await addServerFromShell({ url: raw });
    return added.error
      ? added
      : { ok: true, server: added.server?.url, state: added.state };
  });

  // The startup recovery screen asks for the local server without giving up
  // the configured address: this fallback lasts until the app is closed.
  ipcMain.handle("vertice:setup-local", async (event) => {
    const choice = serverChoice;
    if (!choice || choice.window?.webContents !== event.sender)
      return { error: "unauthorized origin" };
    try {
      if (!server) await startEmbeddedServer();
      appUrl = server.url;
      appOrigin = new URL(appUrl).origin;
      configureSession();
      log(`startup recovery: using the local server at ${appUrl}`);
      if (serverChoice !== choice) return { ok: true, url: appUrl };
      serverChoice = null;
      choice.window.destroy();
      choice.resolve("local");
      return { ok: true, url: appUrl };
    } catch (error) {
      console.error("[vertice] could not start the local server:", error);
      return { error: error.message };
    }
  });

  // Only the app's own window talks to these channels.
  const guard = (handler) => async (event, payload) => {
    if (!fromAppWindow(event)) return { error: "unauthorized origin" };
    try {
      return await handler(payload, event);
    } catch (error) {
      console.error("[vertice] bridge failed:", error);
      return { error: error.message };
    }
  };

  ipcMain.handle(
    "vertice:open-external",
    guard(async (url) => {
      const text = String(url ?? "").trim();
      if (!/^(?:vscode|https?):/i.test(text))
        return { ok: false, error: "URL inválida." };
      await shell.openExternal(text);
      return { ok: true };
    }),
  );

  // The client can still ask for the Local server from the offline screen.
  // In the shell this changes the selected item and the content view; it never
  // reloads the whole window.
  ipcMain.handle(
    "vertice:iniciar-servidor-local",
    guard(async () => {
      const result = persistSelection(null);
      if (result.error) return result;
      return { ok: true, url: server?.url ?? "" };
    }),
  );

  // Language and notification choices are device-wide, like the shortcuts.
  // The synchronous read seeds localStorage in the content preload before the
  // page's stores and the i18n detector run.
  ipcMain.on("vertice:preferencias-ler-sync", (event) => {
    event.returnValue = fromAppWindow(event) ? readGlobalPreferences() : null;
  });

  ipcMain.handle(
    "vertice:preferencias-ler",
    guard(async () => ({ preferencias: readGlobalPreferences() })),
  );

  ipcMain.handle(
    "vertice:preferencias-salvar",
    guard(async (change) => {
      const preferencias = writeGlobalPreferences(change);
      broadcastGlobalPreferences(preferencias);
      return { preferencias };
    }),
  );

  ipcMain.handle(
    "vertice:atalhos-ler",
    guard(async () => ({ atalhos: readGlobalShortcuts() })),
  );

  ipcMain.handle(
    "vertice:atalhos",
    guard(async (payload) => {
      // New clients send { mapa, persistir }: only a real change is saved and
      // broadcast. Suspending shortcuts while recording/without a session
      // still unregisters them, but must not erase the global file.
      const envelope =
        payload && typeof payload === "object" && "mapa" in payload;
      const bindings = envelope ? payload.mapa : payload;
      if (!envelope) {
        // An older client (served by an older remote server) does not know
        // about the device-wide map. Once it exists, keep using it instead of
        // letting that server's localStorage overwrite every other server.
        const global = readGlobalShortcuts();
        if (global) return registerShortcuts(global);
        writeGlobalShortcuts(bindings);
        const result = registerShortcuts(bindings);
        broadcastGlobalShortcuts(bindings);
        return result;
      }
      const persist = payload.persistir === true;
      if (persist) writeGlobalShortcuts(bindings);
      const result = registerShortcuts(bindings);
      if (persist) broadcastGlobalShortcuts(bindings);
      return result;
    }),
  );

  // Custom title bar buttons (frameless window). Closing goes through the
  // same path as the system X: hides in the tray.
  // The notification says what was pressed; the main window opens the room chat.
  ipcMain.handle(
    "vertice:notificar",
    guard(async (notice) => {
      const text = (value, max) => String(value ?? "").trim().slice(0, max);
      const roomCode = text(notice?.codigoDaSala, 8).toUpperCase();
      if (!/^[A-Z0-9]{1,8}$/.test(roomCode)) return { error: "invalid room" };
      showNotification({
        titulo: text(notice?.titulo, 60) || "Vértice",
        corpo: text(notice?.corpo, 160),
        sala: text(notice?.sala, 40),
        codigoDaSala: roomCode,
      });
      return { ok: true };
    }),
  );
  ipcMain.on("notificacao:clicar", (event) => {
    const appWindow = BrowserWindow.fromWebContents(event.sender);
    const data = appWindow ? notificationNotice.get(appWindow) : null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      showWindow();
      if (data) contentView?.webContents.send("vertice:abrir-sala", data.codigoDaSala);
    }
    if (appWindow) closeNotification(appWindow);
  });
  ipcMain.on("notificacao:fechar", (event) => {
    const appWindow = BrowserWindow.fromWebContents(event.sender);
    if (appWindow) closeNotification(appWindow);
  });

  ipcMain.handle(
    "vertice:segundo-plano",
    guard(async (enabled) => {
      const isEnabled = Boolean(enabled);
      const current =
        backgroundBlocker !== null &&
        powerSaveBlocker.isStarted(backgroundBlocker);
      if (isEnabled && !current) {
        backgroundBlocker =
          powerSaveBlocker.start("prevent-app-suspension");
      } else if (!isEnabled && backgroundBlocker !== null) {
        if (powerSaveBlocker.isStarted(backgroundBlocker))
          powerSaveBlocker.stop(backgroundBlocker);
        backgroundBlocker = null;
      }
      return {
        ativo:
          backgroundBlocker !== null &&
          powerSaveBlocker.isStarted(backgroundBlocker),
      };
    }),
  );

  ipcMain.handle(
    "vertice:janela",
    guard(async (action) => {
      if (!mainWindow) return { maximizada: false };
      if (action === "minimizar") mainWindow.minimize();
      else if (action === "alternar-maximizar")
        mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
      else if (action === "fechar") mainWindow.close();
      return { maximizada: mainWindow.isMaximized() };
    }),
  );

  ipcMain.handle("vertice:themes-publish", async (event, input) => {
    if (!fromAppWindow(event)) return { error: "unauthorized origin" };
    const store = server?.themes;
    if (!store) return { error: "local server unavailable" };
    try {
      const theme = input?.theme ?? {};
      const payload = {
        name: String(input?.name ?? theme.name ?? "Theme").slice(0, 64),
        startsAt: input?.startsAt ?? null,
        endsAt: input?.endsAt ?? null,
        forced: Boolean(input?.forced),
        local: true,
        theme: {
          background: theme.background ?? { kind: "solid", color: "#101312" },
          overlay: theme.overlay,
          blur: theme.blur,
          fit: theme.fit,
          position: theme.position,
          palette: theme.palette,
          advanced: theme.advanced,
          soundPackId: theme.soundPackId ?? null,
          soundOverrides: theme.soundOverrides ?? {},
        },
      };
      const item = input?.publishedId
        ? await store.updateTheme(input.publishedId, payload)
        : await store.createTheme(payload);
      if (input?.background?.bytes) {
        await store.saveThemeAsset(item.id, {
          kind: "background",
          stream: Readable.from(Buffer.from(input.background.bytes)),
          mime: input.background.mime,
          declaredSize: input.background.bytes.byteLength,
        });
      }
      for (const [slot, asset] of Object.entries(input?.sounds ?? {})) {
        if (!asset?.bytes) continue;
        await store.saveThemeAsset(item.id, {
          kind: "sound",
          slot,
          stream: Readable.from(Buffer.from(asset.bytes)),
          mime: asset.mime,
          declaredSize: asset.bytes.byteLength,
        });
      }
      for (const [index, asset] of Object.entries(
        input?.advancedAssets ?? {},
      )) {
        if (!asset?.bytes) continue;
        await store.saveThemeAsset(item.id, {
          kind: "advanced",
          slot: String(index),
          stream: Readable.from(Buffer.from(asset.bytes)),
          mime: asset.mime,
          declaredSize: asset.bytes.byteLength,
        });
      }
      server?.notifyThemeChange?.();
      return { ok: true, id: item.id };
    } catch (error) {
      return { error: String(error?.message ?? error) };
    }
  });

  ipcMain.handle("vertice:themes-unpublish", async (event, id) => {
    if (!fromAppWindow(event)) return { error: "unauthorized origin" };
    try {
      await server?.themes?.deleteTheme(id);
      server?.notifyThemeChange?.();
      return { ok: true };
    } catch (error) {
      return { error: String(error?.message ?? error) };
    }
  });

  ipcMain.handle(
    "vertice:servidor",
    guard(async () => ({
      emUso: appUrl,
      configurado: configState().selected,
      embutido: !configState().selected,
    })),
  );

  ipcMain.handle(
    "vertice:atualizacao-status",
    guard(async () =>
      updater?.status() ??
      (unavailableReason
        ? unavailableState(unavailableReason, app.getVersion())
        : { estado: "verificando", versaoAtual: app.getVersion() }),
    ),
  );
  ipcMain.handle(
    "vertice:atualizacao-verificar",
    guard(async () =>
      updater?.check() ??
      (unavailableReason
        ? unavailableState(unavailableReason, app.getVersion())
        : { estado: "verificando", versaoAtual: app.getVersion() }),
    ),
  );
  ipcMain.handle(
    "vertice:atualizacao-instalar",
    guard(async () =>
      updater?.install() ?? {
        error: "Updates are only available in the installed app.",
      },
    ),
  );

  ipcMain.handle(
    "vertice:sources",
    guard(async () => {
      // Headless end-to-end tests have no desktop portal. Electron's Linux
      // implementation can block the main process enumerating screens there,
      // so the bridge answers with an empty catalogue instead of hanging.
      if (process.env.VERTICE_TEST_EMPTY_SCREENS === "1") return { sources: [] };
      const screenOnly = process.env.VERTICE_TEST_SCREEN_ONLY === "1";
      const timeoutMs = Number(process.env.VERTICE_TEST_SCREEN_TIMEOUT_MS) || 8000;
      let sources;
      try {
        sources = await Promise.race([
          desktopCapturer.getSources({
            types: screenOnly ? ["screen"] : ["screen", "window"],
            thumbnailSize: { width: 320, height: 180 },
            fetchWindowIcons: !screenOnly,
          }),
          new Promise((_, reject) => {
            const timer = setTimeout(
              () => reject(new Error("could not list screens in time")),
              timeoutMs,
            );
            timer.unref?.();
          }),
        ]);
      } catch (error) {
        // A portal without a screen picker must not leave the selector
        // spinning forever; the interface treats an empty list as "none".
        console.error("[vertice] could not list screens:", error.message);
        return { sources: [], error: "sources-unavailable" };
      }
      cachedSources = sources;
      return {
        sources: sources.map((source) => ({
          id: source.id,
          name: source.name,
          kind: source.id.startsWith("screen") ? "screen" : "window",
          thumbnail: source.thumbnail.isEmpty()
            ? null
            : source.thumbnail.toDataURL(),
          icon: source.appIcon?.isEmpty() ? null : source.appIcon?.toDataURL(),
        })),
      };
    }),
  );

  ipcMain.handle(
    "vertice:audio-outputs",
    guard(async () => ({
      mode: systemAudio.systemAudioMode(),
      available: await systemAudio.isAvailable(),
      excludesSelf: await systemAudio.canExcludeSelf(),
      outputs: await systemAudio.listOutputs(),
      diagnostico: systemAudio.diagnostico(),
    })),
  );

  ipcMain.handle(
    "vertice:prepare-capture",
    guard(async ({ sourceId, withSystemAudio, outputId } = {}, event) => {
      captureOwner = contentIds.get(event.sender.id) ?? null;
      pendingCapture = {
        sourceId,
        withSystemAudio: Boolean(withSystemAudio),
        processLoopback: false,
        windowsLoopback: false,
      };
      if (!withSystemAudio) {
        captureOwner = null;
        await systemAudio.stop();
        return {
          mode: systemAudio.systemAudioMode(),
          audioLabel: null,
          excludesSelf: true,
        };
      }
      const started = await systemAudio.start(outputId);
      pendingCapture.processLoopback = started.mode === "process-loopback";
      pendingCapture.windowsLoopback = started.mode === "loopback-cancel";
      if (pendingCapture.processLoopback)
        log("system audio: native WASAPI exclusion active");
      if (started.error) console.error(`[vertice] ${started.error}`);
      return {
        mode: started.mode,
        audioLabel: started.label,
        excludesSelf: Boolean(started.excludesSelf),
        error: started.error,
      };
    }),
  );

  ipcMain.handle(
    "vertice:release-capture",
    guard(async () => {
      pendingCapture = null;
      captureOwner = null;
      await systemAudio.stop();
      return { ok: true };
    }),
  );

  // Virtual LAN. The agent is started only when the renderer asks for it;
  // the browser and builds without the component receive a clear error.
  ipcMain.handle(
    "vertice:vpn-disponivel",
    guard(async () => ensureVpnAgent().disponivel()),
  );
  ipcMain.handle("vertice:vpn-status", guard(async () => ensureVpnAgent().status()));
  ipcMain.handle("vertice:vpn-install", guard(async () => ensureVpnAgent().install()));
  ipcMain.handle(
    "vertice:vpn-connect",
    guard(async (input) => ensureVpnAgent().connect(input ?? {})),
  );
  ipcMain.handle(
    "vertice:vpn-disconnect",
    guard(async (room) => ensureVpnAgent().disconnect(room)),
  );
  ipcMain.handle(
    "vertice:vpn-firewall",
    guard(async (profile) => ensureVpnAgent().setFirewall(profile)),
  );
  ipcMain.handle(
    "vertice:vpn-apps",
    guard(async () => ensureVpnAgent().listApps()),
  );
}

function registerShellBridge() {
  const fromShell = (event) =>
    Boolean(
      mainWindow &&
        !mainWindow.isDestroyed() &&
        event.sender === mainWindow.webContents,
    );
  const handle = (channel, task) =>
    ipcMain.handle(channel, async (event, ...args) => {
      if (!fromShell(event)) return { error: "unauthorized origin" };
      try {
        return await task(...args);
      } catch (error) {
        console.error(`[shell] ${channel}:`, error);
        return { error: String(error?.message ?? error) };
      }
    });

  handle("vertice:shell-servers", () => shellState());
  handle("vertice:shell-add-server", (input) => addServerFromShell(input));
  handle("vertice:shell-server-menu", (id, language, name) =>
    showServerMenu(id, language, name),
  );
  handle("vertice:shell-update-server", (id, input) =>
    updateServerFromShell(id, input),
  );
  handle("vertice:shell-remove-server", (id) => removeServerFromShell(id));
  handle("vertice:shell-select-server", (id) => persistSelection(id));
  handle("vertice:shell-retry", () => {
    void loadContentView({ reload: true });
    return { ok: true };
  });
  handle("vertice:shell-whats-new", () => {
    if (!contentView || contentView.webContents.isDestroyed())
      return { ok: false };
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
    contentView.webContents.send("vertice:abrir-novidades");
    return { ok: true };
  });
  handle("vertice:shell-dialog", (open) => {
    if (!contentView) return { ok: true };
    showContentView(!open && contentStatus.status === "online");
    return { ok: true };
  });
  handle("vertice:shell-is-maximized", () =>
    Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized()),
  );
  handle("vertice:shell-window", (action) => {
    if (!mainWindow || mainWindow.isDestroyed()) return { error: "no window" };
    if (action === "reload") {
      if (contentView && !contentView.webContents.isDestroyed())
        contentView.webContents.reloadIgnoringCache();
      else mainWindow.webContents.reloadIgnoringCache();
    } else if (action === "minimize") mainWindow.minimize();
    else if (action === "maximize") {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === "close") mainWindow.close();
    else return { error: "unknown action" };
    return { ok: true };
  });

  // Every server view reports its own theme, badge, room and voice state.
  // Inactive views stay loaded, so their badges and calls keep updating.
  const contentId = (event) => contentIds.get(event.sender?.id) ?? null;
  ipcMain.on("vertice:content-theme", (event, palette) => {
    const id = contentId(event);
    if (!id) return;
    saveThemeCache(palette, id);
  });
  ipcMain.on("vertice:content-brand", (event, icons) => {
    const id = contentId(event);
    if (!id || !icons || typeof icons !== "object") return;
    const decode = (value) => {
      if (
        typeof value !== "string" ||
        !value.startsWith("data:image/png;base64,") ||
        value.length > 2_000_000
      )
        return null;
      try {
        const image = nativeImage.createFromDataURL(value);
        return image.isEmpty() ? null : image;
      } catch {
        return null;
      }
    };
    const trayImage = decode(icons.tray);
    const windowImage = decode(icons.window);
    if (!trayImage && !windowImage) return;
    brandCache.set(id, { tray: trayImage, window: windowImage });
    if (id === selectedViewId()) applyBrand(id);
  });
  ipcMain.on("vertice:content-badge", (event, count) => {
    const id = contentId(event);
    if (!id) return;
    saveBadge(count, id);
  });
  ipcMain.on("vertice:content-room", (event, name) => {
    const id = contentId(event);
    if (!id) return;
    setViewMeta(id, { room: String(name ?? "").slice(0, 120) });
  });
  ipcMain.on("vertice:content-voice", (event, active) => {
    const id = contentId(event);
    if (!id) return;
    setViewMeta(id, { voice: Boolean(active) });
  });
  ipcMain.on("vertice:content-language", (event, language) => {
    if (!contentId(event)) return;
    const value = String(language ?? "").slice(0, 2).toLowerCase();
    if (!["pt", "en", "es"].includes(value)) return;
    currentLanguage = value;
    sendToShell("vertice:shell-language", value);
  });
}

function fail(title, error) {
  const message = error?.stack || error?.message || String(error);
  console.error(`[vertice] ${title}: ${message}`);
  if (isSmokeTest) {
    app.exit(1);
    return;
  }
  dialog.showErrorBox(title, message);
  app.exit(1);
}

async function createWindow() {
  if (!server) await startEmbeddedServer();
  shellReady = false;
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    // The interface has its own compact layout (drawer + top bar), so the window
    // can go down to phone widths instead of being clamped to the desktop.
    minWidth: 320,
    minHeight: 360,
    show: false,
    backgroundColor: "#101312",
    title: "Vértice",
    icon: getWindowIcon(),
    // The shell draws the title bar and the rail; the server client lives in a
    // child WebContentsView below/right of them.
    frame: !FRAMELESS,
    webPreferences: {
      preload: join(currentDir, "shell-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [
        `--vertice-version=${app.getVersion()}`,
        `--vertice-language=${currentLanguage}`,
      ],
      backgroundThrottling: false,
    },
  });


  mainWindow.on("closed", () => {
    contentView = null;
    activeViewId = null;
    contentViews.clear();
    contentMeta.clear();
    contentIds.clear();
    contentWindows.clear();
    mainWindow = null;
    shellReady = false;
  });
  // The shell title bar toggles maximize/restore and the content view follows
  // the new client area.
  for (const [event, maximized] of [
    ["maximize", true],
    ["unmaximize", false],
  ])
    mainWindow.on(event, () => {
      scheduleContentBounds();
      sendToShell("vertice:shell-maximized", maximized);
    });
  for (const event of [
    "resize",
    "enter-full-screen",
    "leave-full-screen",
  ])
    mainWindow.on(event, scheduleContentBounds);
  // Leaving native fullscreen (F11/OS) must also drop the HTML fullscreen
  // state, otherwise the content view would keep covering the shell.
  mainWindow.on("leave-full-screen", () => {
    if (!htmlFullscreenView) return;
    const view = htmlFullscreenView;
    htmlFullscreenView = null;
    scheduleContentBounds();
    void view.webContents
      .executeJavaScript(
        "document.fullscreenElement && document.exitFullscreen().catch(() => {})",
      )
      .catch(() => undefined);
  });

  mainWindow.webContents.on("did-finish-load", () => {
    shellReady = true;
    broadcastShellState();
    sendToShell("vertice:shell-content", contentStatus);
    const state = configState();
    const cached = state.themes[state.selected ?? "local"];
    if (cached) sendToShell("vertice:shell-theme", cached);
    // Showing on ready-to-show mapped the window while it was still
    // about:blank (a white frame). The shell is loaded here; a short pause
    // lets its first frame reach the compositor before the map.
    if (!mainWindow.isVisible()) {
      setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isVisible())
          return;
        mainWindow.show();
        if (isDev) mainWindow.webContents.openDevTools({ mode: "detach" });
      }, 200);
    }
  });
  mainWindow.webContents.on(
    "did-fail-load",
    (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      fail("Vértice shell did not load", `${description} (${code}) opening ${url}`);
    },
  );
  mainWindow.webContents.on("preload-error", (_event, path, error) => {
    log(`shell preload failed (${path}): ${error?.stack || error}`);
  });
  mainWindow.on("unresponsive", () => log("the shell stopped responding"));
  const recentReloads = [];
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    log(
      `shell renderer exited: ${details?.reason}` +
        ` (exit ${details?.exitCode ?? "?"})`,
    );
    if (quitting || isSmokeTest) return;
    const now = Date.now();
    recentReloads.push(now);
    while (recentReloads.length && now - recentReloads[0] > 120_000)
      recentReloads.shift();
    if (recentReloads.length > 2) {
      log("shell renderer crashed again; not reloading another time");
      return;
    }
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
    }, 800);
  });
  mainWindow.webContents.on("console-message", (...args) => {
    const event = args[0];
    const level = typeof event === "object" ? event.level : args[1];
    const text = typeof event === "object" ? event.message : args[2];
    const isError = level === "error" || level >= 2;
    const isWarning = level === "warning" || level === 1;
    if (isError || (isDev && isWarning)) {
      console.error(`[shell] ${text}`);
      writeLog("pagina", `[shell:${level}] ${text}`);
    }
  });

  // Detached chat/stage windows belong to the content view, not to the shell.
  mainWindow.on("close", (event) => {
    // With a tray, closing hides the window and the call keeps running. Without
    // one (GNOME without an extension, for example), hiding would leave the app
    // inaccessible — but closing during a call would drop it. In that case the
    // window minimizes instead, and the taskbar brings it back.
    if (!quitting && (tray || backgroundBlocker !== null)) {
      event.preventDefault();
      if (tray) mainWindow.hide();
      else mainWindow.minimize();
      return;
    }
    for (const appWindow of contentWindows) appWindow.close();
  });

  const shellUrl = new URL("/shell.html", server.url).href;
  await mainWindow.loadURL(shellUrl);
  await loadContentView();
  if (pendingDeepLink) {
    const link = pendingDeepLink;
    pendingDeepLink = null;
    await handleDeepLink(link);
  }
  log("window ready");
  await runDevHooks();
  if (isSmokeTest) {
    await Promise.allSettled([
      stopServer(),
      systemAudio.stop(),
      stopEditorBridgeService(),
    ]);
    app.exit(0);
  }
}

// Hooks used by the test scripts (`pnpm shot`, `pnpm test:audio`).
// Never active in the packaged app: running arbitrary JS from the environment only
// makes sense on the developer's machine.
async function runPopupTestScript(scriptPath) {
  const source = await readFile(scriptPath, "utf8");
  const deadline = Date.now() + 30000;
  let popup = null;
  while (Date.now() < deadline) {
    popup = BrowserWindow.getAllWindows().find(
      (window) =>
        window !== mainWindow &&
        !window.isDestroyed() &&
        window.webContents &&
        window.webContents.getURL() !== "" &&
        window.webContents.getURL() !== "about:blank",
    );
    if (popup) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!popup) throw new Error("central popup did not open");
  log(`test popup: ${popup.webContents.getURL()}`);
  const loadedUntil = Date.now() + 15000;
  while (Date.now() < loadedUntil && popup.webContents.isLoading())
    await new Promise((resolve) => setTimeout(resolve, 100));
  log(`test popup title: ${popup.getTitle()}`);
  log("test popup: running script");
  const bridge = await popup.webContents
    .executeJavaScript("typeof window.vertice", true)
    .catch(() => "error");
  log(`test popup bridge: ${bridge}`);
  // The popup may close itself right after posting the code; waiting for the
  // executeJavaScript result across that teardown can hang. The content script
  // is the actual assertion gate, so this script runs in the background.
  void popup.webContents
    .executeJavaScript(source, true)
    .then((result) => console.log(`POPUP ${JSON.stringify(result)}`))
    .catch((error) =>
      console.error(`POPUP ${JSON.stringify({ error: error.message })}`),
    );
  return null;
}

async function runDevHooks() {
  if (app.isPackaged) return;
  const scriptPath = process.env.VERTICE_TEST_SCRIPT;
  const popupScriptPath = process.env.VERTICE_TEST_POPUP_SCRIPT;
  // The popup script starts before the content script: the content script is
  // the one that opens the window, and its promise only resolves after the
  // popup finishes the official flow.
  const popupPromise = popupScriptPath
    ? runPopupTestScript(popupScriptPath).catch((error) => {
        console.error(`POPUP ${JSON.stringify({ error: error.message })}`);
        return null;
      })
    : null;
  if (scriptPath) {
    // The test surface is published by a React effect; the script must not run
    // before `ui`/`state` exist.
    const readyUntil = Date.now() + 20000;
    while (Date.now() < readyUntil) {
      const ready = await contentView.webContents
        .executeJavaScript("Boolean(window.ui && window.state)", true)
        .catch(() => false);
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const source = await readFile(scriptPath, "utf8");
    try {
      const result = await contentView.webContents.executeJavaScript(
        source,
        true,
      );
      console.log(`RESULT ${JSON.stringify(result)}`);
      // Window out of view, as when the person streams a game: that is when
      // Chromium throttles the page's timers.
      if (process.env.VERTICE_TEST_ESCONDER === "1") mainWindow.hide();
    } catch (error) {
      console.error(`RESULT ${JSON.stringify({ error: error.message })}`);
      app.exit(1);
      return;
    }
  }
  if (popupPromise) await popupPromise;
  const shotDir = process.env.VERTICE_SHOT;
  if (shotDir) {
    for (const size of (process.env.VERTICE_SHOT_SIZES || "1280x820,900x620")
      .split(",")
      .map((pair) => pair.split("x").map(Number))) {
      mainWindow.setContentSize(size[0], size[1]);
      await new Promise((resolve) => setTimeout(resolve, 900));
      const image = await contentView.webContents.capturePage();
      const file = join(shotDir, `vertice-${size[0]}x${size[1]}.png`);
      await writeFile(file, image.toPNG());
      log(`capture saved to ${file}`);
    }
  }
  // The call test needs this app to stay alive while the second
  // client connects; whoever started it terminates the process at the end.
  if ((scriptPath || shotDir) && process.env.VERTICE_TEST_KEEPALIVE !== "1") {
    // `app.exit` does not fire before-quit: tearing down the audio here avoids leaving
    // virtual sink and source loaded in the sound server.
    await Promise.allSettled([
      stopServer(),
      systemAudio.stop(),
      stopEditorBridgeService(),
    ]);
    app.exit(0);
  }
}

// A self-signed certificate on localhost is accepted; any other host is not.
app.on("certificate-error", (event, _contents, url, _error, _cert, callback) => {
  // The shell and the Local server are on localhost and may use a self-signed
  // certificate. A remote server still needs a valid certificate.
  const isLocal = /^https:\/\/(localhost|127\.0\.0\.1)(?::\d+)?\//i.test(url);
  if (!isLocal) return callback(false);
  event.preventDefault();
  callback(true);
});

// Vértice notifications (Steam style): their own small windows, in the corner of the screen.
const openNotifications = [];
// Who was shown with each window: the click needs to know the room.
const notificationNotice = new WeakMap();
const NOTIFICATION_SIZE = { width: 340, height: 84 };

const workArea = () => {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  return { x, y, width, height };
};

function repositionNotifications() {
  const area = workArea();
  openNotifications.forEach((appWindow, index) => {
    if (appWindow.isDestroyed()) return;
    const { x, y } = stackPosition({ index, area, ...NOTIFICATION_SIZE });
    appWindow.setPosition(x, y, false);
  });
}

function closeNotification(appWindow) {
  const index = openNotifications.indexOf(appWindow);
  if (index >= 0) openNotifications.splice(index, 1);
  if (!appWindow.isDestroyed()) appWindow.close();
  repositionNotifications();
}

function showNotification(notice) {
  // The oldest gives way when the stack fills up.
  while (openNotifications.length >= MAX_STACK) closeNotification(openNotifications[0]);
  const { x, y } = stackPosition({ index: 0, area: workArea(), ...NOTIFICATION_SIZE });
  const appWindow = new BrowserWindow({
    width: NOTIFICATION_SIZE.width,
    height: NOTIFICATION_SIZE.height,
    x,
    y,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    show: false,
    webPreferences: {
      preload: join(currentDir, "notification-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // The new one goes at the bottom (index 0); the old ones move up.
  openNotifications.unshift(appWindow);
  notificationNotice.set(appWindow, notice);
  repositionNotifications();
  appWindow.once("ready-to-show", () => appWindow.showInactive());
  appWindow.webContents.once("did-finish-load", () =>
    appWindow.webContents.send("notificacao:dados", notice),
  );
  appWindow.on("closed", () => {
    const index = openNotifications.indexOf(appWindow);
    if (index >= 0) openNotifications.splice(index, 1);
    repositionNotifications();
  });
  appWindow.loadFile(join(currentDir, "notification.html"), {
    query: { lang: currentLanguage },
  });
  // Disappears on its own: whoever does not click is not left with a screen full of notices.
  setTimeout(() => {
    if (!appWindow.isDestroyed()) closeNotification(appWindow);
  }, 6200);
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// Opening Vértice again (app menu or a vertice:// link) brings the window
// back, even hidden in the tray — it is the way out when the tray icon does
// not appear (GNOME without a tray extension, for example).
app.on("second-instance", (_event, argv) => {
  showWindow();
  const link = deepLinkFromArgv(argv);
  if (link) void handleDeepLink(link);
});

async function startUpdater() {
  if (updater || !app.isPackaged || isSmokeTest) return;
  const notifyInterface = (estado) => sendToContent(UPDATE_EVENT, estado);
  // Updates always come from the official release feed, never from the server
  // this installation is connected to. The feed is fixed in update-source.js.
  // On Linux the AppImage replaces itself silently. The .deb cannot do that
  // without root, so the simplest safe flow downloads the package and asks the
  // system (pkexec/polkit) to install it.
  if (process.platform === "linux" && !process.env.APPIMAGE) {
    try {
      const { createDebUpdater } = await import("./deb-updater.js");
      updater = createDebUpdater({ app, onChange: notifyInterface });
      updater.start();
    } catch (error) {
      unavailableReason = "falha";
      console.error("[vertice] deb updater unavailable:", error);
    }
    return;
  }
  try {
    // Loaded only in the packaged app: development has no update metadata,
    // and importing the module earlier would only add noise.
    const { default: electronUpdater } = await import("electron-updater");
    updater = createUpdater({
      app,
      autoUpdater: electronUpdater.autoUpdater,
      isPackaged: app.isPackaged,
      platform: process.platform,
      env: process.env,
      onChange: notifyInterface,
    });
    updater.start();
  } catch (error) {
    unavailableReason = "falha";
    console.error("[vertice] updater unavailable:", error);
  }
}

function mountTray() {
  if (isSmokeTest) return;
  try {
    tray = createTray({
      Tray,
      Menu,
      nativeImage,
      show: showWindow,
      language: currentLanguage,
      quit: () => {
        quitting = true;
        app.quit();
      },
    });
    applyBrand();
  } catch (failure) {
    tray = null;
    log(`tray unavailable (${failure.message}); closing the window quits the app`);
  }
}

app.whenReady().then(async () => {
  // Before the window, the agent or the audio helper: everything they spawn
  // must be inside the job from the start.
  sessionJob.start();
  currentLanguage =
    normalizeLanguage(process.env.VERTICE_IDIOMA) ??
    normalizeLanguage(app.getLocale()) ??
    currentLanguage;
  try {
    // Without the menu bar (File, Edit…) on Linux and Windows: the custom
    // title bar has no menus. On macOS the system menu remains — that is
    // where Cmd+Q and copy/paste come from.
    if (FRAMELESS) Menu.setApplicationMenu(null);
    registerThemeLibrary();
    registerBridge();
    registerShellBridge();
    await startEditorBridgeService();
    // Old installs only had `server`; it becomes the first rail item and stays
    // selected. Fresh installs start on Local.
    migrateServerConfig();
    await resolveServer();
    // The tray comes before the window: an X right at opening (page still
    // loading) already has somewhere to go, instead of quitting the app.
    mountTray();
    await createWindow();
    // Keep the shell's seasonal decoration correct if the app stays open when
    // the calendar enters or leaves December.
    let lastSeason = activeSeason()?.id ?? null;
    setInterval(() => {
      const next = activeSeason()?.id ?? null;
      if (next === lastSeason) return;
      lastSeason = next;
      broadcastShellState();
    }, 60_000).unref?.();
    // After the window: the status dialog and the "restart to update" chip
    // need somewhere to receive events.
    void startUpdater();
  } catch (error) {
    fail(translate("app.startFailed", {}, currentLanguage), error);
  }

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow();
    else showWindow();
  });
});

app.on("will-quit", () => {
  vpnAgent?.stop();
  vpnAgent = null;
});

app.on("window-all-closed", () => {
  if (settingUp) return;
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  if (
    backgroundBlocker !== null &&
    powerSaveBlocker.isStarted(backgroundBlocker)
  )
    powerSaveBlocker.stop(backgroundBlocker);
  backgroundBlocker = null;
  globalShortcut.unregisterAll();
  updater?.stop();
  sessionJob.stop();
});

app.on("before-quit", (event) => {
  quitting = true;
  flushShellCache();
  if (!server && !systemAudio.isRunning() && !editorBridgeHttp) return;
  event.preventDefault();
  Promise.allSettled([
    stopServer(),
    systemAudio.stop(),
    stopEditorBridgeService(),
  ]).then(() => app.quit());
});

process.on("unhandledRejection", (error) =>
  fail("Erro inesperado no Vértice", error),
);
