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
import { atalhoGlobalValido, criarEscutaPassiva } from "./shortcuts.js";
import { criarBandeja } from "./tray.js";
import { idiomaDoDesktop, normalizeLanguage, traduzir } from "./i18n.js";
import { desenharIcone } from "./icon.js";
import { MAXIMO_NA_PILHA, posicaoDaPilha } from "./notifications.js";
import { createSystemAudioCapture } from "./audio-capture.js";
import { createVpnAgent } from "./vpn/agent.js";
import { createSessionJob } from "./session-job.js";
import {
  criarAtualizador,
  estadoIndisponivel,
  UPDATE_EVENT,
} from "./updater.js";

const currentDir = dirname(fileURLToPath(import.meta.url));

// Windows: one job object owns the VPN agent and the audio helper. It is
// started before any of them (in `whenReady`) so neither survives the app.
const sessionJob = createSessionJob({
  app,
  log: (linha) => registrarLog("vpn", linha),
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
const PROTOCOLO = 1;
const VERSAO = JSON.parse(
  readFileSync(join(currentDir, "..", "package.json"), "utf8"),
).version;

// Language of the main-process screens. `VERTICE_IDIOMA` wins; without it, the
// system locale decides (Chromium is already born with it).
let idiomaDesktop = idiomaDoDesktop();
const idiomaDoAmbiente = normalizeLanguage(process.env.VERTICE_IDIOMA);
if (idiomaDoAmbiente) app.commandLine.appendSwitch("lang", idiomaDoAmbiente);

// Remote server: the app becomes only the client and starts no server at all.
// Precedence: --server=... > VERTICE_SERVER > the user's config.json.
function normalizarServidor(bruto) {
  const text = String(bruto ?? "").trim();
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

function servidorConfigurado() {
  const daLinhaDeComando = process.argv
    .find((arg) => arg.startsWith("--server="))
    ?.slice("--server=".length);
  const bruto =
    daLinhaDeComando || process.env.VERTICE_SERVER || lerConfig()?.server;
  if (!bruto) return null;
  const origem = normalizarServidor(bruto);
  if (!origem)
    console.error(`[vertice] invalid server address: ${bruto}`);
  return origem;
}

// "Never configured" is different from "chose this machine's server": the
// latter writes server: null, and it makes no sense to ask again.
function precisaConfigurar() {
  // On Windows, the installer asks.
  if (process.platform === "win32") return false;
  if (process.env.VERTICE_SMOKE === "1") return false;
  if (process.env.VERTICE_TEST_SCRIPT && !process.env.VERTICE_SETUP_SCRIPT)
    return false;
  if (servidorConfigurado()) return false;
  return lerConfig() === null;
}

// Two configuration sources: the user's (editable at any time) and the
// one the Windows installer writes with the address provided during installation.
function arquivosDeConfig() {
  const files = [join(app.getPath("userData"), "config.json")];
  if (app.isPackaged)
    files.push(join(process.resourcesPath, "app-config.json"));
  return files;
}

function arquivoDeConfigDoUsuario() {
  return join(app.getPath("userData"), "config.json");
}

function lerConfig() {
  for (const file of arquivosDeConfig()) {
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
let escolhaDeServidor = null;
// Between closing the setup screen and opening the main window there is
// no window; without this flag Electron would quit the app in that interval.
let configurando = false;

function abrirConfiguracaoInicial(motivo = null) {
  configurando = true;
  return new Promise((resolve) => {
    const appWindow = new BrowserWindow({
      width: 480,
      height: 620,
      resizable: false,
      backgroundColor: "#101312",
      title: "Vértice",
      icon: obterIconeDaJanela(),
      webPreferences: {
        preload: join(currentDir, "setup-preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    appWindow.setMenuBarVisibility(false);
    escolhaDeServidor = { resolve, janela: appWindow };
    appWindow
      .loadFile(join(currentDir, "setup.html"), {
        query: {
          lang: idiomaDesktop,
          recovery: motivo ? "1" : "0",
          server: servidorConfigurado() ?? "",
        },
      })
      .then(async () => {
      // The reason the screen came back must appear on it, otherwise the person
      // retypes the same address.
      if (motivo)
        await appWindow.webContents.executeJavaScript(
          `window.verticeMotivo = ${JSON.stringify(motivo)};` +
            `window.verticeEndereco = ${JSON.stringify(servidorConfigurado())};` +
            `document.dispatchEvent(new Event("vertice:motivo"));`,
        );
      if (app.isPackaged || !process.env.VERTICE_SETUP_SCRIPT) return;
      const roteiro = await readFile(process.env.VERTICE_SETUP_SCRIPT, "utf8");
      appWindow.webContents
        .executeJavaScript(
          `window.VERTICE_SETUP_URL = ${JSON.stringify(process.env.VERTICE_SETUP_URL || "")};` +
            `window.VERTICE_IMPOSTOR = ${JSON.stringify(process.env.VERTICE_IMPOSTOR || "")};`,
        )
        .then(() => appWindow.webContents.executeJavaScript(roteiro, true))
        .then((resultado) => console.log(`SETUP ${JSON.stringify(resultado)}`))
        .catch((error) => console.error("[vertice] screen script:", error));
    });
    appWindow.on("closed", () => {
      // Closing without choosing means giving up on opening the app.
      if (!escolhaDeServidor) return;
      escolhaDeServidor = null;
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
function explicarFalha(origem, error) {
  const text = String(error?.message || error?.code || "");
  if (/Unexpected server response/i.test(text))
    return traduzir("setup.notVertice", { origem }, idiomaDesktop);
  if (/ECONNREFUSED/i.test(text))
    return traduzir("setup.refused", { origem }, idiomaDesktop);
  if (/ENOTFOUND|EAI_AGAIN/i.test(text))
    return traduzir("setup.notFound", { origem }, idiomaDesktop);
  if (/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH/i.test(text))
    return traduzir("setup.unreachable", { origem }, idiomaDesktop);
  if (/certificate|SSL|TLS/i.test(text))
    return traduzir("setup.certificate", { origem }, idiomaDesktop);
  return text
    ? traduzir("setup.genericDetail", { origem, detalhe: text }, idiomaDesktop)
    : traduzir("setup.generic", { origem }, idiomaDesktop);
}

function verificarServidor(origem, tempoLimite = 8000) {
  return new Promise((resolve) => {
    let socket;
    let encerrado = false;
    const terminar = (resultado) => {
      if (encerrado) return;
      encerrado = true;
      clearTimeout(relogio);
      try {
        socket?.terminate();
      } catch {
        /* already down */
      }
      resolve(resultado);
    };
    const relogio = setTimeout(
      () =>
        terminar({
          error: traduzir("setup.timeout", { origem }, idiomaDesktop),
        }),
      tempoLimite,
    );

    try {
      socket = new WebSocket(origem.replace(/^http/, "ws"));
    } catch (failure) {
      return terminar({ error: explicarFalha(origem, failure) });
    }

    socket.on("open", () =>
      socket.send(
        JSON.stringify({ type: "cliente", protocolo: PROTOCOLO, versao: VERSAO }),
      ),
    );
    socket.on("error", (error) => terminar({ error: explicarFalha(origem, error) }));
    socket.on("close", () =>
      terminar({
        error: traduzir("setup.closed", { origem }, idiomaDesktop),
      }),
    );
    socket.on("message", (data) => {
      let message;
      try {
        message = JSON.parse(String(data));
      } catch {
        return terminar({
          error: traduzir("setup.notVertice", { origem }, idiomaDesktop),
        });
      }
      if (message?.type === "incompativel")
        return terminar({ error: message.message });
      if (message?.type !== "vertice")
        return terminar({
          error: traduzir("setup.notVertice", { origem }, idiomaDesktop),
        });
      if (message.protocolo !== PROTOCOLO)
        return terminar({
          error: traduzir(
            "setup.versionMismatch",
            {
              origem,
              versao: message.versao,
              protocolo: message.protocolo,
              versaoApp: VERSAO,
              protocoloApp: PROTOCOLO,
            },
            idiomaDesktop,
          ),
        });
      terminar({ ok: true, versao: message.versao });
    });
  });
}

async function gravarServidor(bruto) {
  const origem = bruto === null || bruto === "" ? null : normalizarServidor(bruto);
  if (bruto && !origem)
    return { error: traduzir("setup.invalidAddress", {}, idiomaDesktop) };
  if (origem) {
    const verificacao = await verificarServidor(origem);
    if (verificacao.error) return verificacao;
  }
  await writeFile(
    arquivoDeConfigDoUsuario(),
    `${JSON.stringify({ server: origem }, null, 2)}\n`,
  );
  log(origem ? `saved server: ${origem}` : "saved server: this machine");
  return { ok: true, server: origem };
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
let falhaDoServidor = null;
// Starts only in the packaged app; in development the interface explains why.
let atualizador = null;
let motivoSemAtualizacao = app.isPackaged ? null : "desenvolvimento";
// Closing the window only hides it in the tray; `saindo` marks the actual
// shutdown (Quit from the tray, system logout), when it really closes.
let bandeja = null;
let saindo = false;
// Keeps the app running (and WebRTC alive) while the window is hidden in the tray.
let bloqueioDeSegundoPlano = null;
const SEM_MOLDURA = process.platform !== "darwin";

// Window icon (taskbar, alt-tab). The packages' one comes from
// build/icon.png, generated from the same drawing.
let iconeDaJanela;
const obterIconeDaJanela = () =>
  (iconeDaJanela ??= nativeImage.createFromBitmap(desenharIcone(256, { fundo: true }), {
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
const servidorInseguro = (() => {
  const configurado = servidorConfigurado();
  if (!configurado || configurado.startsWith("https://")) return null;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(configurado)) return null;
  return configurado;
})();

if (servidorInseguro) {
  app.commandLine.appendSwitch(
    "unsafely-treat-insecure-origin-as-secure",
    servidorInseguro,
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

const LIMITE_DO_LOG = 2 * 1024 * 1024;
let pastaDeLogs = null;

/** Appends one line to userData/logs/<name>.log, rotating once at 2 MB. */
function registrarLog(nome, linha) {
  try {
    if (!pastaDeLogs) pastaDeLogs = join(app.getPath("userData"), "logs");
    mkdirSync(pastaDeLogs, { recursive: true });
    const arquivo = join(pastaDeLogs, `${nome}.log`);
    try {
      if (statSync(arquivo).size > LIMITE_DO_LOG)
        renameSync(arquivo, `${arquivo}.1`);
    } catch {
      /* first write */
    }
    appendFileSync(arquivo, `${new Date().toISOString()} ${linha}\n`, "utf8");
  } catch {
    /* diagnostics must never break the app */
  }
}

function log(message) {
  const linha = `[vertice] ${message}`;
  console.log(linha);
  registrarLog("vertice", linha);
}

process.on("uncaughtException", (error) => {
  log(`uncaughtException: ${error?.stack || error}`);
});
process.on("unhandledRejection", (reason) => {
  log(`unhandledRejection: ${reason?.stack || String(reason)}`);
});
app.on("child-process-gone", (_evento, detalhes) => {
  log(
    `processo filho encerrou: ${detalhes?.type} ${detalhes?.reason}` +
      ` (exit ${detalhes?.exitCode ?? "?"})`,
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
  falhaDoServidor = null;
  const remoto = servidorConfigurado();
  if (remoto) {
    // Ask before loading the page. A dead server leaves loadURL pending for a
    // long time, with no window contents and no way to choose another address.
    const verificacao = await verificarServidor(remoto, 6000);
    if (verificacao.error) {
      falhaDoServidor = verificacao.error;
      log(`configured server did not answer: ${verificacao.error}`);
      return;
    }
    appUrl = remoto;
    log(`using the server ${appUrl} (no local server will be started)`);
    if (servidorInseguro)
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
    const verificacao = await verificarServidor(local, 3000);
    if (verificacao.ok) {
      appUrl = local;
      log(`reusing the server already running at ${appUrl}`);
      return;
    }
    log(`port ${requestedPort} is taken by another program (${verificacao.error})`);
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
      let respondido = false;
      const respond = (resposta) => {
        if (respondido) return;
        respondido = true;
        callback(resposta);
      };
      const desistir = setTimeout(() => {
        console.error("[vertice] could not list screens in time.");
        respond({});
      }, 8000);
      try {
        const escolhida = cachedSources.find(
          (item) => item.id === pendingCapture?.sourceId,
        );
        const sources = escolhida
          ? [escolhida]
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
        const temAudio = Boolean(
          audio || (wantsAudio && pendingCapture?.processLoopback),
        );
        log(`capture delivered: ${source.name}${temAudio ? " with audio" : ""}`);
        respond(audio ? { video: source, audio } : { video: source });
      } catch (error) {
        console.error("[vertice] screen capture failed:", error);
        respond({});
      } finally {
        clearTimeout(desistir);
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

// Global shortcuts requested by the page. The format is Electron's
// "accelerator"; validation repeats the page's, because nothing coming from
// there is trusted (rules and tests in desktop/shortcuts.js).
//
// The preferred path only LISTENS to the keyboard (libuiohook): the key goes to
// the focused program — with M bound to mute, M keeps typing M — and the
// action happens alongside. globalShortcut, by contrast, takes the key from the whole
// system; it remains only for when listening does not start (Wayland, missing library).
const ACOES_DE_ATALHO = new Set(["microfone", "som", "audio"]);
const atalhosRegistrados = new Set();
let escutaPassiva;

function obterEscutaPassiva() {
  if (escutaPassiva !== undefined) return escutaPassiva;
  escutaPassiva = null;
  // On Wayland no program sees other programs' keys.
  if (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === "wayland") {
    log("shortcuts: Wayland session, using exclusive system shortcuts");
    return escutaPassiva;
  }
  try {
    const { uIOhook } = createRequire(import.meta.url)("uiohook-napi");
    escutaPassiva = criarEscutaPassiva({
      teclado: uIOhook,
      aoAcionar: (acao) => mainWindow?.webContents.send("vertice:atalho", acao),
    });
    uIOhook.start();
    app.on("will-quit", () => uIOhook.stop());
    log("shortcuts: passive keyboard listening active");
  } catch (failure) {
    escutaPassiva = null;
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
  return escutaPassiva;
}

function registrarAtalhos(mapa) {
  const pedidos = Object.fromEntries(
    Object.entries(mapa ?? {}).filter(([acao]) => ACOES_DE_ATALHO.has(acao)),
  );
  const passiva = obterEscutaPassiva();
  if (passiva) return passiva.definir(pedidos);

  for (const shortcut of atalhosRegistrados) globalShortcut.unregister(shortcut);
  atalhosRegistrados.clear();
  const recusados = {};
  for (const [acao, shortcut] of Object.entries(pedidos)) {
    if (shortcut === null) continue;
    if (!atalhoGlobalValido(shortcut)) {
      recusados[acao] = traduzir("shortcuts.invalid", {}, idiomaDesktop);
      continue;
    }
    // False when another program (or the system) already uses the combination.
    const aceito = globalShortcut.register(shortcut, () =>
      mainWindow?.webContents.send("vertice:atalho", acao),
    );
    if (aceito) atalhosRegistrados.add(shortcut);
    else recusados[acao] = traduzir("shortcuts.inUse", {}, idiomaDesktop);
  }
  return { recusados };
}

function garantirAgenteVpn() {
  if (!vpnAgent) {
    vpnAgent = createVpnAgent({
      app,
      log: (linha) => registrarLog("vpn", linha),
      onSpawn: (pid) => sessionJob.track(pid),
    });
    vpnAgent.onEvent((evento) => {
      if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send("vertice:vpn-event", evento);
    });
  }
  return vpnAgent;
}

function registerBridge() {
  // Used by the first-run screen and the app settings.
  ipcMain.handle("vertice:definir-servidor", async (event, bruto) => {
    // Only the initial setup screen or the app window change this.
    const daTelaInicial =
      escolhaDeServidor?.janela?.webContents === event.sender;
    if (!daTelaInicial && !fromAppWindow(event))
      return { error: "origem não autorizada" };
    const resultado = await gravarServidor(bruto).catch((error) => ({
      error: error.message,
    }));
    if (resultado.error) return resultado;

    if (daTelaInicial) {
      // The person closed the setup window while the check was running: there
      // is nowhere to deliver the result, and this must not be mistaken for a
      // settings change (which would relaunch the app behind their back).
      if (!escolhaDeServidor) return resultado;
      // First run: continues the normal flow with the choice made.
      const { resolve, janela: window } = escolhaDeServidor;
      escolhaDeServidor = null;
      window.destroy();
      resolve(true);
      return resultado;
    }
    // Change from settings: the address only takes effect from the next start.
    app.relaunch();
    app.exit(0);
    return resultado;
  });

  // The startup recovery screen asks for the local server without giving up
  // the configured address: this fallback lasts until the app is closed.
  ipcMain.handle("vertice:setup-local", async (event) => {
    const escolha = escolhaDeServidor;
    if (!escolha || escolha.janela?.webContents !== event.sender)
      return { error: "origem não autorizada" };
    try {
      if (!server) await startEmbeddedServer();
      appUrl = server.url;
      appOrigin = new URL(appUrl).origin;
      configureSession();
      log(`startup recovery: using the local server at ${appUrl}`);
      if (escolhaDeServidor !== escolha) return { ok: true, url: appUrl };
      escolhaDeServidor = null;
      escolha.janela.destroy();
      escolha.resolve("local");
      return { ok: true, url: appUrl };
    } catch (error) {
      console.error("[vertice] could not start the local server:", error);
      return { error: error.message };
    }
  });

  // Only the app's own window talks to these channels.
  const guard = (handler) => async (event, payload) => {
    if (!fromAppWindow(event)) return { error: "origem não autorizada" };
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
    guard(async (mapa) => registrarAtalhos(mapa)),
  );

  // Custom title bar buttons (frameless window). Closing goes through the
  // same path as the system X: hides in the tray.
  // The notification says what was pressed; the main window opens the room chat.
  ipcMain.handle(
    "vertice:notificar",
    guard(async (notice) => {
      const text = (value, max) => String(value ?? "").trim().slice(0, max);
      const codigo = text(notice?.codigoDaSala, 8).toUpperCase();
      if (!/^[A-Z0-9]{1,8}$/.test(codigo)) return { error: "sala inválida" };
      mostrarNotificacao({
        titulo: text(notice?.titulo, 60) || "Vértice",
        corpo: text(notice?.corpo, 160),
        sala: text(notice?.sala, 40),
        codigoDaSala: codigo,
      });
      return { ok: true };
    }),
  );
  ipcMain.on("notificacao:clicar", (event) => {
    const appWindow = BrowserWindow.fromWebContents(event.sender);
    const data = appWindow ? avisoDaNotificacao.get(appWindow) : null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mostrarJanela();
      if (data) mainWindow.webContents.send("vertice:abrir-sala", data.codigoDaSala);
    }
    if (appWindow) fecharNotificacao(appWindow);
  });
  ipcMain.on("notificacao:fechar", (event) => {
    const appWindow = BrowserWindow.fromWebContents(event.sender);
    if (appWindow) fecharNotificacao(appWindow);
  });

  ipcMain.handle(
    "vertice:segundo-plano",
    guard(async (ativo) => {
      const ligado = Boolean(ativo);
      const atual =
        bloqueioDeSegundoPlano !== null &&
        powerSaveBlocker.isStarted(bloqueioDeSegundoPlano);
      if (ligado && !atual) {
        bloqueioDeSegundoPlano =
          powerSaveBlocker.start("prevent-app-suspension");
      } else if (!ligado && bloqueioDeSegundoPlano !== null) {
        if (powerSaveBlocker.isStarted(bloqueioDeSegundoPlano))
          powerSaveBlocker.stop(bloqueioDeSegundoPlano);
        bloqueioDeSegundoPlano = null;
      }
      return {
        ativo:
          bloqueioDeSegundoPlano !== null &&
          powerSaveBlocker.isStarted(bloqueioDeSegundoPlano),
      };
    }),
  );

  ipcMain.handle(
    "vertice:janela",
    guard(async (acao) => {
      if (!mainWindow) return { maximizada: false };
      if (acao === "minimizar") mainWindow.minimize();
      else if (acao === "alternar-maximizar")
        mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
      else if (acao === "fechar") mainWindow.close();
      return { maximizada: mainWindow.isMaximized() };
    }),
  );

  ipcMain.handle("vertice:themes-publish", async (event, input) => {
    if (!fromAppWindow(event)) return { error: "origem não autorizada" };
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
    if (!fromAppWindow(event)) return { error: "origem não autorizada" };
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
      configurado: lerConfig()?.server ?? null,
      // After the temporary fallback the saved address is still remote, but
      // the window is already being served by the embedded server.
      embutido:
        Boolean(server && appUrl === server.url) || !servidorConfigurado(),
    })),
  );

  ipcMain.handle(
    "vertice:atualizacao-status",
    guard(async () =>
      atualizador?.status() ??
      (motivoSemAtualizacao
        ? estadoIndisponivel(motivoSemAtualizacao, app.getVersion())
        : { estado: "verificando", versaoAtual: app.getVersion() }),
    ),
  );
  ipcMain.handle(
    "vertice:atualizacao-verificar",
    guard(async () =>
      atualizador?.verificar() ??
      (motivoSemAtualizacao
        ? estadoIndisponivel(motivoSemAtualizacao, app.getVersion())
        : { estado: "verificando", versaoAtual: app.getVersion() }),
    ),
  );
  ipcMain.handle(
    "vertice:atualizacao-instalar",
    guard(async () =>
      atualizador?.instalar() ?? {
        error: "Atualizações disponíveis apenas no aplicativo instalado.",
      },
    ),
  );

  ipcMain.handle(
    "vertice:sources",
    guard(async () => {
      const sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 320, height: 180 },
        fetchWindowIcons: true,
      });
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
    guard(async () => garantirAgenteVpn().disponivel()),
  );
  ipcMain.handle("vertice:vpn-status", guard(async () => garantirAgenteVpn().status()));
  ipcMain.handle("vertice:vpn-install", guard(async () => garantirAgenteVpn().install()));
  ipcMain.handle(
    "vertice:vpn-connect",
    guard(async (input) => garantirAgenteVpn().connect(input ?? {})),
  );
  ipcMain.handle(
    "vertice:vpn-disconnect",
    guard(async (room) => garantirAgenteVpn().disconnect(room)),
  );
  ipcMain.handle(
    "vertice:vpn-firewall",
    guard(async (profile) => garantirAgenteVpn().setFirewall(profile)),
  );
  ipcMain.handle(
    "vertice:vpn-apps",
    guard(async () => garantirAgenteVpn().listApps()),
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
    icon: obterIconeDaJanela(),
    // Linux and Windows: without the system frame, the page draws the title
    // bar (BarraDeTitulo). On macOS the native one remains, with the system buttons.
    frame: !SEM_MOLDURA,
    webPreferences: {
      preload: join(currentDir, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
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
  for (const [event, maximizada] of [["maximize", true], ["unmaximize", false]])
    mainWindow.on(event, () => mainWindow?.webContents.send("vertice:janela-maximizada", maximizada));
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
          title: "Palco — Vértice",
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
  const filhas = new Set();
  mainWindow.webContents.on("did-create-window", (appWindow) => {
    filhas.add(appWindow);
    appWindow.on("closed", () => filhas.delete(appWindow));
  });
  mainWindow.on("close", (event) => {
    // With a tray, closing hides the window and the call keeps running. Without
    // one (GNOME without an extension, for example), hiding would leave the app
    // inaccessible — but closing during a call would drop it. In that case the
    // window minimizes instead, and the taskbar brings it back.
    if (!saindo && (bandeja || bloqueioDeSegundoPlano !== null)) {
      event.preventDefault();
      if (bandeja) mainWindow.hide();
      else mainWindow.minimize();
      return;
    }
    for (const appWindow of filhas) appWindow.close();
  });
  mainWindow.webContents.on(
    "did-fail-load",
    async (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      // A configured address that does not open left the application with no way out: the
      // setup screen did not come back, and only editing the file by hand could
      // fix it. Now it comes back, with the reason written.
      if (servidorConfigurado()) {
        log(`configured server did not respond: ${description} (${code})`);
        mainWindow?.destroy();
        mainWindow = null;
        const escolheu = await abrirConfiguracaoInicial(
          `Could not open ${url}: ${description}.`,
        );
        if (escolheu) app.relaunch();
        app.exit(0);
        return;
      }
      fail("Vértice não carregou", `${description} (${code}) ao abrir ${url}`);
    },
  );
  mainWindow.webContents.on("preload-error", (_event, caminho, error) => {
    log(`preload falhou (${caminho}): ${error?.stack || error}`);
  });
  mainWindow.on("unresponsive", () => log("a janela parou de responder"));
  // A renderer crash used to leave a black window with no way back. Log the
  // reason and reload once or twice, so a GPU/driver hiccup recovers by itself.
  const recargasRecentes = [];
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    log(
      `renderer encerrou: ${details?.reason}` +
        ` (exit ${details?.exitCode ?? "?"})`,
    );
    if (saindo || isSmokeTest) return;
    const agora = Date.now();
    const recentes = recargasRecentes.filter((t) => agora - t < 120000);
    recentes.push(agora);
    recargasRecentes.splice(0, recargasRecentes.length, ...recentes);
    if (recentes.length > 2) {
      log("renderer caiu de novo; não vou recarregar outra vez");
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
    const erro = level === "error" || level >= 2;
    const aviso = level === "warning" || level === 1;
    if (erro || (isDev && aviso)) {
      console.error(`[página] ${text}`);
      registrarLog("pagina", `[${level}] ${text}`);
    }
  });

  // The end-to-end scripts observe the client's internal state; it is only
  // published when the page is opened this way, never in normal use.
  const urlDaJanela = process.env.VERTICE_TEST_SCRIPT
    ? new URL("?teste=1", appUrl).href
    : appUrl;
  await mainWindow.loadURL(urlDaJanela);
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
    const source = await readFile(scriptPath, "utf8");
    try {
      const result = await mainWindow.webContents.executeJavaScript(
        source,
        true,
      );
      console.log(`RESULTADO ${JSON.stringify(result)}`);
      // Window out of view, as when the person streams a game: that is when
      // Chromium throttles the page's timers.
      if (process.env.VERTICE_TEST_ESCONDER === "1") mainWindow.hide();
    } catch (error) {
      console.error(`RESULTADO ${JSON.stringify({ error: error.message })}`);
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
const notificacoesAbertas = [];
// Who was shown with each window: the click needs to know the room.
const avisoDaNotificacao = new WeakMap();
const TAMANHO_DA_NOTIFICACAO = { largura: 340, altura: 84 };

// Electron calls width/height what the stack calls largura/altura.
const areaDeTrabalho = () => {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  return { x, y, largura: width, altura: height };
};

function reposicionarNotificacoes() {
  const area = areaDeTrabalho();
  notificacoesAbertas.forEach((appWindow, indice) => {
    if (appWindow.isDestroyed()) return;
    const { x, y } = posicaoDaPilha({ indice, area, ...TAMANHO_DA_NOTIFICACAO });
    appWindow.setPosition(x, y, false);
  });
}

function fecharNotificacao(appWindow) {
  const indice = notificacoesAbertas.indexOf(appWindow);
  if (indice >= 0) notificacoesAbertas.splice(indice, 1);
  if (!appWindow.isDestroyed()) appWindow.close();
  reposicionarNotificacoes();
}

function mostrarNotificacao(notice) {
  // The oldest gives way when the stack fills up.
  while (notificacoesAbertas.length >= MAXIMO_NA_PILHA) fecharNotificacao(notificacoesAbertas[0]);
  const { x, y } = posicaoDaPilha({ indice: 0, area: areaDeTrabalho(), ...TAMANHO_DA_NOTIFICACAO });
  const appWindow = new BrowserWindow({
    width: TAMANHO_DA_NOTIFICACAO.largura,
    height: TAMANHO_DA_NOTIFICACAO.altura,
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
  notificacoesAbertas.unshift(appWindow);
  avisoDaNotificacao.set(appWindow, notice);
  reposicionarNotificacoes();
  appWindow.once("ready-to-show", () => appWindow.showInactive());
  appWindow.webContents.once("did-finish-load", () =>
    appWindow.webContents.send("notificacao:dados", notice),
  );
  appWindow.on("closed", () => {
    const indice = notificacoesAbertas.indexOf(appWindow);
    if (indice >= 0) notificacoesAbertas.splice(indice, 1);
    reposicionarNotificacoes();
  });
  appWindow.loadFile(join(currentDir, "notification.html"), {
    query: { lang: idiomaDesktop },
  });
  // Disappears on its own: whoever does not click is not left with a screen full of notices.
  setTimeout(() => {
    if (!appWindow.isDestroyed()) fecharNotificacao(appWindow);
  }, 6200);
}

function mostrarJanela() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// Opening Vértice again (app menu) brings the window back, even
// hidden in the tray — it is the way out when the tray icon does not appear
// (GNOME without a tray extension, for example).
app.on("second-instance", mostrarJanela);

async function startUpdater() {
  if (atualizador || !app.isPackaged || isSmokeTest) return;
  const avisarInterface = (estado) => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send(UPDATE_EVENT, estado);
  };
  // The update feed belongs to the server this installation was configured to
  // use, not to the temporary local fallback. Without this, a configured
  // server that is momentarily down makes the app check
  // http://localhost:8080/updates and report "no feed" until the next launch.
  const feed = servidorConfigurado() ?? appUrl;
  // On Linux the AppImage replaces itself silently. The .deb cannot do that
  // without root, so the simplest safe flow downloads the package and asks the
  // system (pkexec/polkit) to install it.
  if (process.platform === "linux" && !process.env.APPIMAGE) {
    try {
      const { criarAtualizadorDeb } = await import("./deb-updater.js");
      atualizador = criarAtualizadorDeb({ app, aoMudar: avisarInterface });
      atualizador.iniciar(feed);
    } catch (error) {
      motivoSemAtualizacao = "falha";
      console.error("[vertice] deb updater unavailable:", error);
    }
    return;
  }
  try {
    // Loaded only in the packaged app: development has no update metadata,
    // and importing the module earlier would only add noise.
    const { default: electronUpdater } = await import("electron-updater");
    atualizador = criarAtualizador({
      app,
      autoUpdater: electronUpdater.autoUpdater,
      estaEmpacotado: app.isPackaged,
      plataforma: process.platform,
      ambiente: process.env,
      aoMudar: avisarInterface,
    });
    atualizador.iniciar(feed);
  } catch (error) {
    motivoSemAtualizacao = "falha";
    console.error("[vertice] updater unavailable:", error);
  }
}

function montarBandeja() {
  if (isSmokeTest) return;
  try {
    bandeja = criarBandeja({
      Tray,
      Menu,
      nativeImage,
      mostrar: mostrarJanela,
      idioma: idiomaDesktop,
      sair: () => {
        saindo = true;
        app.quit();
      },
    });
  } catch (failure) {
    bandeja = null;
    log(`tray unavailable (${failure.message}); closing the window quits the app`);
  }
}

app.whenReady().then(async () => {
  // Before the window, the agent or the audio helper: everything they spawn
  // must be inside the job from the start.
  sessionJob.start();
  idiomaDesktop =
    normalizeLanguage(process.env.VERTICE_IDIOMA) ??
    normalizeLanguage(app.getLocale()) ??
    idiomaDesktop;
  try {
    // Without the menu bar (File, Edit…) on Linux and Windows: the custom
    // title bar has no menus. On macOS the system menu remains — that is
    // where Cmd+Q and copy/paste come from.
    if (SEM_MOLDURA) Menu.setApplicationMenu(null);
    registerBridge();
    if (precisaConfigurar() && !(await abrirConfiguracaoInicial())) {
      app.exit(0);
      return;
    }
    await resolveServer();
    if (falhaDoServidor) {
      // Same way out as a page that fails to load, but without waiting for the
      // browser's own timeout: retry, change the address, or use this machine.
      const escolha = await abrirConfiguracaoInicial(falhaDoServidor);
      configurando = false;
      if (!escolha) {
        app.exit(0);
        return;
      }
      if (escolha === "local") {
        // The setup bridge already started the embedded server and set appUrl.
      } else {
        // The address was verified while saving, so continue without
        // restarting the process. If "this machine" was chosen persistently
        // (old preload), resolveServer starts the embedded server.
        appUrl = servidorConfigurado() ?? "";
        if (!appUrl) {
          await resolveServer();
          if (falhaDoServidor || !appUrl) {
            app.exit(0);
            return;
          }
        } else {
          log(`using the server ${appUrl} after the recovery screen`);
        }
      }
      falhaDoServidor = null;
    }
    appOrigin = new URL(appUrl).origin;
    configureSession();
    // The tray comes before the window: an X right at opening (page still
    // loading) already has somewhere to go, instead of quitting the app.
    montarBandeja();
    await createWindow();
    configurando = false;
    // After the window: the status dialog and the "restart to update" chip
    // need somewhere to receive events.
    void startUpdater();
  } catch (error) {
    configurando = false;
    fail(traduzir("app.startFailed", {}, idiomaDesktop), error);
  }

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow();
    else mostrarJanela();
  });
});

app.on("will-quit", () => {
  vpnAgent?.stop();
  vpnAgent = null;
});

app.on("window-all-closed", () => {
  if (configurando) return;
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  if (
    bloqueioDeSegundoPlano !== null &&
    powerSaveBlocker.isStarted(bloqueioDeSegundoPlano)
  )
    powerSaveBlocker.stop(bloqueioDeSegundoPlano);
  bloqueioDeSegundoPlano = null;
  globalShortcut.unregisterAll();
  atualizador?.parar();
  sessionJob.stop();
});

app.on("before-quit", (event) => {
  saindo = true;
  if (!server && !systemAudio.isRunning()) return;
  event.preventDefault();
  Promise.allSettled([stopServer(), systemAudio.stop()]).then(() => app.quit());
});

process.on("unhandledRejection", (error) =>
  fail("Erro inesperado no Vértice", error),
);
