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
} from "electron";
import { createRequire } from "node:module";
import { createConnection } from "node:net";
import { WebSocket } from "ws";
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { startVerticeServer } from "../server/server.js";
import { createThemeLibrary } from "./theme-library.js";
import { createPassiveListener, isValidGlobalShortcut } from "./shortcuts.js";
import { createTray } from "./tray.js";
import { desktopLanguage, normalizeLanguage, translate } from "./i18n.js";
import { drawIcon } from "./icon.js";
import { MAX_STACK, stackPosition } from "./notifications.js";
import { createSystemAudioCapture } from "./audio-capture.js";
import { createVpnAgent } from "./vpn/agent.js";
import { createSessionJob } from "./session-job.js";
import {
  createUpdater,
  unavailableState,
  UPDATE_EVENT,
} from "./updater.js";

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

// Windows: one job object owns the VPN agent and the audio helper. It is
// started before any of them (in `whenReady`) so neither survives the app.
const sessionJob = createSessionJob({
  app,
  log: (line) => writeLog("vpn", line),
});

const systemAudio = createSystemAudioCapture({
  platform: process.platform,
  onFrame: (pcm) =>
    mainWindow?.webContents.send("vertice:process-loopback-frame", pcm),
  onSpawn: (pid) => sessionJob.track(pid),
});

const requestedPort = Number(process.env.PORT || 8080);

// Same number as the server and the web client: the handshake only makes sense if
// all three ends of the project carry the same notion of compatibility.
const PROTOCOL = 2;
const VERSION = JSON.parse(
  readFileSync(join(currentDir, "..", "package.json"), "utf8"),
).version;

// Language of the main-process screens. `VERTICE_IDIOMA` wins; without it, the
// system locale decides (Chromium is already born with it).
let currentLanguage = desktopLanguage();
const environmentLanguage = normalizeLanguage(process.env.VERTICE_IDIOMA);
if (environmentLanguage) app.commandLine.appendSwitch("lang", environmentLanguage);

// Remote server: the app becomes only the client and starts no server at all.
// Precedence: --server=... > VERTICE_SERVER > the user's config.json.
function normalizeServer(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  // A machine address on the local network is usually typed without a scheme
  // ("192.168.0.10:8080", "servidor.local"). Requiring http:// by hand only creates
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
    fromCommandLine || process.env.VERTICE_SERVER || readConfig()?.server;
  if (!raw) return null;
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
      if (conteudo && typeof conteudo === "object" && "server" in conteudo)
        return conteudo;
    } catch {
      /* missing or invalid file: try the next one */
    }
  }
  return null;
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
  await writeFile(
    userConfigFile(),
    `${JSON.stringify({ server: origin }, null, 2)}\n`,
  );
  log(origin ? `saved server: ${origin}` : "saved server: this machine");
  return { ok: true, server: origin };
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
let mainWindow = null;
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

// Window icon (taskbar, alt-tab). The packages' one comes from
// build/icon.png, generated from the same drawing.
let windowIcon;
const getWindowIcon = () =>
  (windowIcon ??= nativeImage.createFromBitmap(drawIcon(256, { background: true }), {
    width: 256,
    height: 256,
  }));
// Source chosen in the app selector, read by the getDisplayMedia handler.
let pendingCapture = null;
// Sources from the last selector listing: avoids a second (slow) scan
// when responding to getDisplayMedia.
let cachedSources = [];

// One window per machine: the second run only focuses the one already open.
if (!app.requestSingleInstanceLock()) app.exit(0);

// Chromium only grants microphone and screen capture in a secure context. A
// home server at http://network-ip is not considered secure, and without this the
// app would open with audio simply nonexistent, with no explanation.
const insecureServer = (() => {
  const configured = configuredServer();
  if (!configured || configured.startsWith("https://")) return null;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(configured)) return null;
  return configured;
})();

if (insecureServer) {
  app.commandLine.appendSwitch(
    "unsafely-treat-insecure-origin-as-secure",
    insecureServer,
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
  serverFailure = null;
  const remoto = configuredServer();
  if (remoto) {
    // Ask before loading the page. A dead server leaves loadURL pending for a
    // long time, with no window contents and no way to choose another address.
    const verification = await verifyServer(remoto, 6000);
    if (verification.error) {
      serverFailure = verification.error;
      log(`configured server did not answer: ${verification.error}`);
      return;
    }
    appUrl = remoto;
    log(`using the server ${appUrl} (no local server will be started)`);
    if (insecureServer)
      console.warn(
        `[vertice] warning: ${appUrl} does not use HTTPS. The microphone was allowed` +
          " for this address, but signaling (including account passwords)" +
          " travels unencrypted. Use HTTPS outside your local network.",
      );
    return;
  }
  // In development a `pnpm dev:server` is often already running: reuse it.
  // A busy port proves nothing — Steam, for example, leaves the embedded
  // browser debugging at 127.0.0.1:8080, and the window (with the bridge and
  // the microphone and screen permissions) loaded its page. Only reuses
  // whoever speaks the protocol; otherwise the embedded server starts on another port.
  if (await isPortOpen(requestedPort)) {
    const local = `${secure ? "https" : "http"}://localhost:${requestedPort}`;
    const verification = await verifyServer(local, 3000);
    if (verification.ok) {
      appUrl = local;
      log(`reusing the server already running at ${appUrl}`);
      return;
    }
    log(`port ${requestedPort} is taken by another program (${verification.error})`);
  }
  const started = await startEmbeddedServer();
  appUrl = started.url;
  log(`server at ${appUrl}`);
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
  ]);
  // Chromium sends the origin sometimes with a trailing slash, sometimes empty (with the real value
  // in `details`). Comparing the raw string rejected the app itself, and without the
  // permission granted the renderer sees no audio device at all.
  const fromApp = (...candidates) => {
    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        if (new URL(candidate).origin === appOrigin) return true;
      } catch {
        /* value is not a URL: try the next one */
      }
    }
    return false;
  };

  // Microphone, screen and clipboard granted only to the app's own origin.
  session.defaultSession.setPermissionRequestHandler(
    (contents, permission, callback) =>
      callback(media.has(permission) && fromApp(contents.getURL())),
  );
  session.defaultSession.setPermissionCheckHandler(
    (contents, permission, origin, details) =>
      media.has(permission) &&
      fromApp(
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
  const url = event.senderFrame?.url || "";
  try {
    return new URL(url).origin === appOrigin;
  } catch {
    return false;
  }
}

/**
 * Local theme library: metadata, assets and per-user preferences in userData.
 * The page talks to it through the preload bridge; rendering reads assets from
 * the `vertice-tema://asset/<id>` scheme below.
 */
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
  handle("vertice:themes-local-save", (library) =>
    themeLibrary.saveLibrary(library),
  );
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
      onTrigger: (action) => mainWindow?.webContents.send("vertice:atalho", action),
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
      mainWindow?.webContents.send("vertice:atalho", action),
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
        mainWindow.webContents.send("vertice:vpn-event", event);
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
    const result = await saveServer(raw).catch((error) => ({
      error: error.message,
    }));
    if (result.error) return result;

    if (fromSetupWindow) {
      // The person closed the setup window while the check was running: there
      // is nowhere to deliver the result, and this must not be mistaken for a
      // settings change (which would relaunch the app behind their back).
      if (!serverChoice) return result;
      // First run: continues the normal flow with the choice made.
      const { resolve, window } = serverChoice;
      serverChoice = null;
      window.destroy();
      resolve(true);
      return result;
    }
    // Change from settings: the address only takes effect from the next start.
    app.relaunch();
    app.exit(0);
    return result;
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
      return await handler(payload);
    } catch (error) {
      console.error("[vertice] bridge failed:", error);
      return { error: error.message };
    }
  };

  // Recovery screen: the configured server is down, so bring up the embedded
  // server and load the window from it. The saved address is deliberately not
  // touched — the next launch tries the remote server again.
  ipcMain.handle(
    "vertice:iniciar-servidor-local",
    guard(async () => {
      if (!server) await startEmbeddedServer();
      appUrl = server.url;
      appOrigin = new URL(appUrl).origin;
      // The window changes origin, so the microphone/screen permissions must
      // be granted for the new one as well.
      configureSession();
      log(`configured server unavailable; using the local server at ${appUrl}`);
      if (!mainWindow || mainWindow.isDestroyed()) await createWindow();
      else {
        const target = process.env.VERTICE_TEST_SCRIPT
          ? new URL("?teste=1", appUrl).href
          : appUrl;
        await mainWindow.loadURL(target);
      }
      return { ok: true, url: appUrl };
    }),
  );

  ipcMain.handle(
    "vertice:atalhos",
    guard(async (bindings) => registerShortcuts(bindings)),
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
      if (data) mainWindow.webContents.send("vertice:abrir-sala", data.codigoDaSala);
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
      return { ok: true, id: item.id };
    } catch (error) {
      return { error: String(error?.message ?? error) };
    }
  });

  ipcMain.handle("vertice:themes-unpublish", async (event, id) => {
    if (!fromAppWindow(event)) return { error: "unauthorized origin" };
    try {
      await server?.themes?.deleteTheme(id);
      return { ok: true };
    } catch (error) {
      return { error: String(error?.message ?? error) };
    }
  });

  ipcMain.handle(
    "vertice:servidor",
    guard(async () => ({
      emUso: appUrl,
      configurado: readConfig()?.server ?? null,
      // After the temporary fallback the saved address is still remote, but
      // the window is already being served by the embedded server.
      embutido:
        Boolean(server && appUrl === server.url) || !configuredServer(),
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
    guard(async ({ sourceId, withSystemAudio, outputId } = {}) => {
      pendingCapture = {
        sourceId,
        withSystemAudio: Boolean(withSystemAudio),
        processLoopback: false,
        windowsLoopback: false,
      };
      if (!withSystemAudio) {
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
    // Linux and Windows: without the system frame, the page draws the title
    // bar (BarraDeTitulo). On macOS the native one remains, with the system buttons.
    frame: !FRAMELESS,
    webPreferences: {
      preload: join(currentDir, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // The renderer shows the version of the app actually installed, not the
      // package.json value frozen into the client bundle at build time.
      additionalArguments: [`--vertice-version=${app.getVersion()}`],
      autoplayPolicy: "no-user-gesture-required",
      // The watchdog and the reconnect backoff must keep their rhythm when the
      // window is hidden in the tray. Audio already keeps the renderer awake;
      // Chromium throttling the timers would only make a dead server look
      // frozen for longer.
      backgroundThrottling: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools({ mode: "detach" });
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  // The title bar toggles the button between maximize and restore.
  for (const [event, maximized] of [["maximize", true], ["unmaximize", false]])
    mainWindow.on(event, () => mainWindow?.webContents.send("vertice:janela-maximizada", maximized));
  // External links (invites, docs) open in the browser, not in orphan windows.
  // The only windows the page can open are the detached chat and the detached
  // stage: blank, fixed names, drawn by the page itself (same connection, same
  // state). Anything else remains denied.
  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (frameName === "vertice-chat" && (url === "" || url === "about:blank"))
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          title: "Chat — Vértice",
          minWidth: 320,
          minHeight: 360,
          backgroundColor: "#171a19",
          autoHideMenuBar: true,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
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
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
        },
      };
    if (url.startsWith("http")) shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });
  // The chat window is a child of this page: without the main one, it has nothing to
  // show — and, if open, it would prevent the app from quitting.
  const children = new Set();
  mainWindow.webContents.on("did-create-window", (appWindow) => {
    children.add(appWindow);
    appWindow.on("closed", () => children.delete(appWindow));
  });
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
    for (const appWindow of children) appWindow.close();
  });
  mainWindow.webContents.on(
    "did-fail-load",
    async (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      // A configured address that does not open left the application with no way out: the
      // setup screen did not come back, and only editing the file by hand could
      // fix it. Now it comes back, with the reason written.
      if (configuredServer()) {
        log(`configured server did not respond: ${description} (${code})`);
        mainWindow?.destroy();
        mainWindow = null;
        const chosen = await openInitialSetup(
          `Could not open ${url}: ${description}.`,
        );
        if (chosen) app.relaunch();
        app.exit(0);
        return;
      }
      fail("Vértice did not load", `${description} (${code}) opening ${url}`);
    },
  );
  mainWindow.webContents.on("preload-error", (_event, path, error) => {
    log(`preload failed (${path}): ${error?.stack || error}`);
  });
  mainWindow.on("unresponsive", () => log("the window stopped responding"));
  // A renderer crash used to leave a black window with no way back. Log the
  // reason and reload once or twice, so a GPU/driver hiccup recovers by itself.
  const recentReloads = [];
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    log(
      `renderer exited: ${details?.reason}` +
        ` (exit ${details?.exitCode ?? "?"})`,
    );
    if (quitting || isSmokeTest) return;
    const now = Date.now();
    const recent = recentReloads.filter((t) => now - t < 120000);
    recent.push(now);
    recentReloads.splice(0, recentReloads.length, ...recent);
    if (recent.length > 2) {
      log("renderer crashed again; not reloading another time");
      return;
    }
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
    }, 800);
  });
  // Renderer errors go to userData/logs/pagina.log in every build: a black
  // window must leave a trace even when the app was opened from the menu.
  mainWindow.webContents.on("console-message", (...args) => {
    // The signature changed between Electron versions: accept both.
    const event = args[0];
    const level = typeof event === "object" ? event.level : args[1];
    const text = typeof event === "object" ? event.message : args[2];
    const isError = level === "error" || level >= 2;
    const isWarning = level === "warning" || level === 1;
    if (isError || (isDev && isWarning)) {
      console.error(`[page] ${text}`);
      writeLog("pagina", `[${level}] ${text}`);
    }
  });

  // The end-to-end scripts observe the client's internal state; it is only
  // published when the page is opened this way, never in normal use.
  const windowUrl = process.env.VERTICE_TEST_SCRIPT
    ? new URL("?teste=1", appUrl).href
    : appUrl;
  await mainWindow.loadURL(windowUrl);
  log("window ready");
  await runDevHooks();
  if (isSmokeTest) {
    await Promise.allSettled([stopServer(), systemAudio.stop()]);
    app.exit(0);
  }
}

// Hooks used by the test scripts (`pnpm shot`, `pnpm test:audio`).
// Never active in the packaged app: running arbitrary JS from the environment only
// makes sense on the developer's machine.
async function runDevHooks() {
  if (app.isPackaged) return;
  const scriptPath = process.env.VERTICE_TEST_SCRIPT;
  if (scriptPath) {
    // The test surface is published by a React effect; the script must not run
    // before `ui`/`state` exist.
    const readyUntil = Date.now() + 20000;
    while (Date.now() < readyUntil) {
      const ready = await mainWindow.webContents
        .executeJavaScript("Boolean(window.ui && window.state)", true)
        .catch(() => false);
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const source = await readFile(scriptPath, "utf8");
    try {
      const result = await mainWindow.webContents.executeJavaScript(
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
  const shotDir = process.env.VERTICE_SHOT;
  if (shotDir) {
    for (const size of (process.env.VERTICE_SHOT_SIZES || "1280x820,900x620")
      .split(",")
      .map((pair) => pair.split("x").map(Number))) {
      mainWindow.setContentSize(size[0], size[1]);
      await new Promise((resolve) => setTimeout(resolve, 900));
      const image = await mainWindow.webContents.capturePage();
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
    await Promise.allSettled([stopServer(), systemAudio.stop()]);
    app.exit(0);
  }
}

// A self-signed certificate on localhost is accepted; any other host is not.
app.on("certificate-error", (event, _contents, url, _error, _cert, callback) => {
  const isLocal =
    url.startsWith(appUrl) && /^https:\/\/(localhost|127\.0\.0\.1)/.test(appUrl);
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

// Opening Vértice again (app menu) brings the window back, even
// hidden in the tray — it is the way out when the tray icon does not appear
// (GNOME without a tray extension, for example).
app.on("second-instance", showWindow);

async function startUpdater() {
  if (updater || !app.isPackaged || isSmokeTest) return;
  const notifyInterface = (estado) => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send(UPDATE_EVENT, estado);
  };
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
    if (needsSetup() && !(await openInitialSetup())) {
      app.exit(0);
      return;
    }
    await resolveServer();
    if (serverFailure) {
      // Same way out as a page that fails to load, but without waiting for the
      // browser's own timeout: retry, change the address, or use this machine.
      const choice = await openInitialSetup(serverFailure);
      settingUp = false;
      if (!choice) {
        app.exit(0);
        return;
      }
      if (choice === "local") {
        // The setup bridge already started the embedded server and set appUrl.
      } else {
        // The address was verified while saving, so continue without
        // restarting the process. If "this machine" was chosen persistently
        // (old preload), resolveServer starts the embedded server.
        appUrl = configuredServer() ?? "";
        if (!appUrl) {
          await resolveServer();
          if (serverFailure || !appUrl) {
            app.exit(0);
            return;
          }
        } else {
          log(`using the server ${appUrl} after the recovery screen`);
        }
      }
      serverFailure = null;
    }
    appOrigin = new URL(appUrl).origin;
    configureSession();
    // The tray comes before the window: an X right at opening (page still
    // loading) already has somewhere to go, instead of quitting the app.
    mountTray();
    await createWindow();
    settingUp = false;
    // After the window: the status dialog and the "restart to update" chip
    // need somewhere to receive events.
    void startUpdater();
  } catch (error) {
    settingUp = false;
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
  if (!server && !systemAudio.isRunning()) return;
  event.preventDefault();
  Promise.allSettled([stopServer(), systemAudio.stop()]).then(() => app.quit());
});

process.on("unhandledRejection", (error) =>
  fail("Erro inesperado no Vértice", error),
);
