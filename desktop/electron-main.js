import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  session,
  shell,
  Tray,
} from "electron";
import { createRequire } from "node:module";
import { createConnection } from "node:net";
import { WebSocket } from "ws";
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { startVerticeServer } from "../server/server.js";
import { atalhoGlobalValido, criarEscutaPassiva } from "./atalhos.js";
import { criarBandeja } from "./bandeja.js";
import { idiomaDoDesktop, normalizarIdioma, traduzir } from "./i18n.js";
import { desenharIcone } from "./icone.js";
import { MAXIMO_NA_PILHA, posicaoDaPilha } from "./notificacoes.js";
import { createSystemAudioCapture } from "./audio-capture.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const systemAudio = createSystemAudioCapture({
  platform: process.platform,
  onFrame: (pcm) =>
    mainWindow?.webContents.send("vertice:process-loopback-frame", pcm),
});

const requestedPort = Number(process.env.PORT || 8080);

// Mesmo número do servidor e do cliente web: o aperto de mão só faz sentido se
// as três pontas do projeto carregarem a mesma noção de compatibilidade.
const PROTOCOLO = 1;
const VERSAO = JSON.parse(
  readFileSync(join(currentDir, "..", "package.json"), "utf8"),
).version;

// Idioma das telas do processo principal. `VERTICE_IDIOMA` vence; sem ele, o
// locale do sistema decide (o Chromium já nasce com ele).
let idiomaDesktop = idiomaDoDesktop();
const idiomaDoAmbiente = normalizarIdioma(process.env.VERTICE_IDIOMA);
if (idiomaDoAmbiente) app.commandLine.appendSwitch("lang", idiomaDoAmbiente);

// Servidor remoto: o app vira só o cliente e não sobe servidor nenhum.
// Precedência: --server=... > VERTICE_SERVER > config.json do usuário.
function normalizarServidor(bruto) {
  const texto = String(bruto ?? "").trim();
  if (!texto) return null;
  // Endereço de máquina na rede local costuma ser digitado sem esquema
  // ("192.168.0.10:8080", "servidor.local"). Exigir http:// à mão só cria
  // atrito; na dúvida assume-se http, que é o que um servidor de rede local
  // serve.
  const comEsquema = /^[a-z][a-z0-9+.-]*:\/\//i.test(texto)
    ? texto
    : `http://${texto}`;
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
    console.error(`[vertice] endereço de servidor inválido: ${bruto}`);
  return origem;
}

// "Nunca configurado" é diferente de "escolheu o servidor desta máquina": o
// segundo grava server: null, e não faz sentido perguntar de novo.
function precisaConfigurar() {
  // No Windows quem pergunta é o instalador.
  if (process.platform === "win32") return false;
  if (process.env.VERTICE_SMOKE === "1") return false;
  if (process.env.VERTICE_TEST_SCRIPT && !process.env.VERTICE_SETUP_SCRIPT)
    return false;
  if (servidorConfigurado()) return false;
  return lerConfig() === null;
}

// Duas origens de configuração: a do usuário (editável a qualquer momento) e a
// que o instalador do Windows grava com o endereço informado na instalação.
function arquivosDeConfig() {
  const arquivos = [join(app.getPath("userData"), "config.json")];
  if (app.isPackaged)
    arquivos.push(join(process.resourcesPath, "app-config.json"));
  return arquivos;
}

function arquivoDeConfigDoUsuario() {
  return join(app.getPath("userData"), "config.json");
}

function lerConfig() {
  for (const arquivo of arquivosDeConfig()) {
    try {
      const conteudo = JSON.parse(readFileSync(arquivo, "utf8"));
      if (conteudo && typeof conteudo === "object" && "server" in conteudo)
        return conteudo;
    } catch {
      /* arquivo ausente ou inválido: tenta o próximo */
    }
  }
  return null;
}

// Tela de primeira execução: roda antes de qualquer conexão, carregada de um
// arquivo local, porque neste ponto ainda não se sabe qual servidor usar.
let escolhaDeServidor = null;
// Entre fechar a tela de configuração e abrir a janela principal não existe
// nenhuma janela; sem esta marca o Electron encerraria o app nesse intervalo.
let configurando = false;

function abrirConfiguracaoInicial(motivo = null) {
  configurando = true;
  return new Promise((resolve) => {
    const janela = new BrowserWindow({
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
    janela.setMenuBarVisibility(false);
    escolhaDeServidor = { resolve, janela };
    janela
      .loadFile(join(currentDir, "setup.html"), {
        query: { lang: idiomaDesktop },
      })
      .then(async () => {
      // O motivo de a tela ter voltado precisa aparecer nela, senão a pessoa
      // repete o mesmo endereço.
      if (motivo)
        await janela.webContents.executeJavaScript(
          `window.verticeMotivo = ${JSON.stringify(motivo)};` +
            `document.dispatchEvent(new Event("vertice:motivo"));`,
        );
      if (app.isPackaged || !process.env.VERTICE_SETUP_SCRIPT) return;
      const roteiro = await readFile(process.env.VERTICE_SETUP_SCRIPT, "utf8");
      janela.webContents
        .executeJavaScript(
          `window.VERTICE_SETUP_URL = ${JSON.stringify(process.env.VERTICE_SETUP_URL || "")};` +
            `window.VERTICE_IMPOSTOR = ${JSON.stringify(process.env.VERTICE_IMPOSTOR || "")};`,
        )
        .then(() => janela.webContents.executeJavaScript(roteiro, true))
        .then((resultado) => console.log(`SETUP ${JSON.stringify(resultado)}`))
        .catch((error) => console.error("[vertice] roteiro da tela:", error));
    });
    janela.on("closed", () => {
      // Fechar sem escolher significa desistir de abrir o app.
      if (!escolhaDeServidor) return;
      escolhaDeServidor = null;
      resolve(false);
    });
  });
}

/**
 * Confere que o endereço é mesmo um servidor Vértice.
 *
 * Responder a uma requisição não prova nada: qualquer site do mundo devolve
 * uma página. O que distingue é falar o protocolo — abrir o WebSocket e mandar
 * as mensagens de abertura. Sem esta checagem, um endereço qualquer era gravado
 * e o app reiniciava apontando para o nada, sem caminho de volta.
 */
/**
 * Traduz a falha para algo que diga o que fazer. "Unexpected server response:
 * 200" é verdade e não ajuda ninguém: quem digitou o endereço de um site
 * precisa ler que aquilo não é um servidor Vértice.
 */
function explicarFalha(origem, erro) {
  const texto = String(erro?.message || erro?.code || "");
  if (/Unexpected server response/i.test(texto))
    return traduzir("setup.notVertice", { origem }, idiomaDesktop);
  if (/ECONNREFUSED/i.test(texto))
    return traduzir("setup.refused", { origem }, idiomaDesktop);
  if (/ENOTFOUND|EAI_AGAIN/i.test(texto))
    return traduzir("setup.notFound", { origem }, idiomaDesktop);
  if (/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH/i.test(texto))
    return traduzir("setup.unreachable", { origem }, idiomaDesktop);
  if (/certificate|SSL|TLS/i.test(texto))
    return traduzir("setup.certificate", { origem }, idiomaDesktop);
  return texto
    ? traduzir("setup.genericDetail", { origem, detalhe: texto }, idiomaDesktop)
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
        /* já caiu */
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
    } catch (erro) {
      return terminar({ error: explicarFalha(origem, erro) });
    }

    socket.on("open", () =>
      socket.send(
        JSON.stringify({ type: "cliente", protocolo: PROTOCOLO, versao: VERSAO }),
      ),
    );
    socket.on("error", (erro) => terminar({ error: explicarFalha(origem, erro) }));
    socket.on("close", () =>
      terminar({
        error: traduzir("setup.closed", { origem }, idiomaDesktop),
      }),
    );
    socket.on("message", (dados) => {
      let mensagem;
      try {
        mensagem = JSON.parse(String(dados));
      } catch {
        return terminar({
          error: traduzir("setup.notVertice", { origem }, idiomaDesktop),
        });
      }
      if (mensagem?.type === "incompativel")
        return terminar({ error: mensagem.message });
      if (mensagem?.type !== "vertice")
        return terminar({
          error: traduzir("setup.notVertice", { origem }, idiomaDesktop),
        });
      if (mensagem.protocolo !== PROTOCOLO)
        return terminar({
          error: traduzir(
            "setup.versionMismatch",
            {
              origem,
              versao: mensagem.versao,
              protocolo: mensagem.protocolo,
              versaoApp: VERSAO,
              protocoloApp: PROTOCOLO,
            },
            idiomaDesktop,
          ),
        });
      terminar({ ok: true, versao: mensagem.versao });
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
  log(origem ? `servidor salvo: ${origem}` : "servidor salvo: desta máquina");
  return { ok: true, server: origem };
}
const secure = Boolean(process.env.HTTPS_KEY && process.env.HTTPS_CERT);
const isDev =
  !app.isPackaged ||
  process.argv.includes("--dev") ||
  process.env.NODE_ENV === "development";
const isSmokeTest = process.env.VERTICE_SMOKE === "1";

let server = null;
let appUrl = "";
let appOrigin = "";
let mainWindow = null;
// Fechar a janela só a esconde na bandeja; `saindo` marca o encerramento de
// verdade (Sair da bandeja, logout do sistema), quando ela fecha mesmo.
let bandeja = null;
let saindo = false;
const SEM_MOLDURA = process.platform !== "darwin";

// Ícone da janela (barra de tarefas, alt-tab). O dos pacotes vem de
// build/icon.png, gerado do mesmo desenho.
let iconeDaJanela;
const obterIconeDaJanela = () =>
  (iconeDaJanela ??= nativeImage.createFromBitmap(desenharIcone(256, { fundo: true }), {
    width: 256,
    height: 256,
  }));
// Fonte escolhida no seletor do app, lida pelo handler de getDisplayMedia.
let pendingCapture = null;
// Fontes da última listagem do seletor: evita uma segunda varredura (lenta) na
// hora de responder ao getDisplayMedia.
let cachedSources = [];

// Uma janela por máquina: a segunda execução apenas foca a que já está aberta.
if (!app.requestSingleInstanceLock()) app.exit(0);

// Chromium só entrega microfone e captura de tela em contexto seguro. Um
// servidor caseiro em http://ip-da-rede não é considerado seguro, e sem isto o
// app abriria com o áudio simplesmente inexistente, sem explicação.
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
  // Captura de tela nativa via portal/PipeWire só vale sob Wayland.
  if (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === "wayland") {
    app.commandLine.appendSwitch("enable-features", "WebRTCPipeWireCapturer");
    app.commandLine.appendSwitch("ozone-platform-hint", "auto");
  }
}

function log(message) {
  console.log(`[vertice] ${message}`);
}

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

async function resolveServer() {
  const remoto = servidorConfigurado();
  if (remoto) {
    appUrl = remoto;
    log(`usando o servidor ${appUrl} (nenhum servidor local será iniciado)`);
    if (servidorInseguro)
      console.warn(
        `[vertice] atenção: ${appUrl} não usa HTTPS. O microfone foi liberado` +
          " para este endereço, mas a sinalização (inclusive senhas de conta)" +
          " trafega sem criptografia. Use HTTPS fora da sua rede local.",
      );
    return;
  }
  // Em desenvolvimento é comum já existir um `pnpm dev:server` rodando: reusa.
  // Porta ocupada não prova nada — o Steam, por exemplo, deixa a depuração do
  // navegador embutido em 127.0.0.1:8080, e a janela (com a ponte e as
  // permissões de microfone e tela) carregava a página dele. Só reaproveita
  // quem fala o protocolo; senão o servidor embutido sobe em outra porta.
  if (await isPortOpen(requestedPort)) {
    const local = `${secure ? "https" : "http"}://localhost:${requestedPort}`;
    const verificacao = await verificarServidor(local, 3000);
    if (verificacao.ok) {
      appUrl = local;
      log(`reaproveitando servidor já ativo em ${appUrl}`);
      return;
    }
    log(`a porta ${requestedPort} está ocupada por outro programa (${verificacao.error})`);
  }
  server = await startVerticeServer({
    port: requestedPort,
    fallbackToFreePort: true,
    // O app desktop é sempre local: mesmo que o ambiente tenha DATABASE_URL,
    // contas persistentes e cargos não devem ligar sozinhos aqui.
    auth: "local",
    // Chat (banco e arquivos) do servidor embutido fica com os dados do app,
    // não na pasta em que ele foi aberto.
    chat: { dados: join(app.getPath("userData"), "chat") },
  });
  appUrl = server.url;
  log(`servidor em ${appUrl}`);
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
  // O Chromium manda a origem ora com barra final, ora vazia (com o valor real
  // em `details`). Comparar a string crua reprovava o próprio app, e sem a
  // permissão concedida o renderer não enxerga nenhum dispositivo de áudio.
  const fromApp = (...candidates) => {
    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        if (new URL(candidate).origin === appOrigin) return true;
      } catch {
        /* valor não é uma URL: tenta o próximo */
      }
    }
    return false;
  };

  // Microfone, tela e área de transferência liberados só para a própria origem.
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
      // Se este callback não for chamado, o getDisplayMedia do renderer fica
      // pendurado para sempre e o compartilhamento trava sem erro nenhum.
      log(`captura solicitada (fonte ${pendingCapture?.sourceId || "padrão"})`);
      let respondido = false;
      const responder = (resposta) => {
        if (respondido) return;
        respondido = true;
        callback(resposta);
      };
      const desistir = setTimeout(() => {
        console.error("[vertice] não consegui listar as telas a tempo.");
        responder({});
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
        // O seletor do app já disse o que compartilhar; sem ele, cai na tela principal.
        const source =
          sources.find((item) => item.id === pendingCapture?.sourceId) ||
          sources.find((item) => item.id.startsWith("screen")) ||
          sources[0];
        if (!source) return responder({});
        // Áudio do sistema por loopback existe apenas no Windows; no Linux ele
        // vem de uma source virtual capturada separadamente pelo renderer.
        const wantsAudio = pendingCapture
          ? pendingCapture.withSystemAudio
          : request.audioRequested;
        const audio =
          wantsAudio && pendingCapture?.windowsLoopback ? "loopback" : undefined;
        const temAudio = Boolean(
          audio || (wantsAudio && pendingCapture?.processLoopback),
        );
        log(`captura entregue: ${source.name}${temAudio ? " com áudio" : ""}`);
        responder(audio ? { video: source, audio } : { video: source });
      } catch (error) {
        console.error("[vertice] captura de tela falhou:", error);
        responder({});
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

// Atalhos globais pedidos pela página. O formato é o "accelerator" do
// Electron; a validação repete a da página, porque daqui não se confia no que
// vem de lá (regras e testes em desktop/atalhos.js).
//
// O caminho preferido só ESCUTA o teclado (libuiohook): a tecla segue para o
// programa em foco — com M vinculado ao mudo, o M continua digitando M — e a
// ação acontece junto. O globalShortcut, ao contrário, toma a tecla do sistema
// inteiro; fica só para quando a escuta não sobe (Wayland, biblioteca ausente).
const ACOES_DE_ATALHO = new Set(["microfone", "som", "audio"]);
const atalhosRegistrados = new Set();
let escutaPassiva;

function obterEscutaPassiva() {
  if (escutaPassiva !== undefined) return escutaPassiva;
  escutaPassiva = null;
  // Em Wayland nenhum programa enxerga as teclas dos outros.
  if (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === "wayland") {
    log("atalhos: sessão Wayland, usando atalhos exclusivos do sistema");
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
    log("atalhos: escuta passiva do teclado ativa");
  } catch (erro) {
    escutaPassiva = null;
    log(`atalhos: escuta passiva indisponível (${erro.message}); usando atalhos exclusivos`);
  }
  return escutaPassiva;
}

function registrarAtalhos(mapa) {
  const pedidos = Object.fromEntries(
    Object.entries(mapa ?? {}).filter(([acao]) => ACOES_DE_ATALHO.has(acao)),
  );
  const passiva = obterEscutaPassiva();
  if (passiva) return passiva.definir(pedidos);

  for (const atalho of atalhosRegistrados) globalShortcut.unregister(atalho);
  atalhosRegistrados.clear();
  const recusados = {};
  for (const [acao, atalho] of Object.entries(pedidos)) {
    if (atalho === null) continue;
    if (!atalhoGlobalValido(atalho)) {
      recusados[acao] = traduzir("shortcuts.invalid", {}, idiomaDesktop);
      continue;
    }
    // Falso quando outro programa (ou o sistema) já usa a combinação.
    const aceito = globalShortcut.register(atalho, () =>
      mainWindow?.webContents.send("vertice:atalho", acao),
    );
    if (aceito) atalhosRegistrados.add(atalho);
    else recusados[acao] = traduzir("shortcuts.inUse", {}, idiomaDesktop);
  }
  return { recusados };
}

function registerBridge() {
  // Usado pela tela de primeira execução e pelas configurações do app.
  ipcMain.handle("vertice:definir-servidor", async (evento, bruto) => {
    // Só a tela de configuração inicial ou a janela do app mudam isto.
    const daTelaInicial =
      escolhaDeServidor?.janela?.webContents === evento.sender;
    if (!daTelaInicial && !fromAppWindow(evento))
      return { error: "origem não autorizada" };
    const resultado = await gravarServidor(bruto).catch((error) => ({
      error: error.message,
    }));
    if (resultado.error) return resultado;

    if (escolhaDeServidor) {
      // Primeira execução: segue o fluxo normal com a escolha feita.
      const { resolve, janela } = escolhaDeServidor;
      escolhaDeServidor = null;
      janela.destroy();
      resolve(true);
      return resultado;
    }
    // Troca pelas configurações: o endereço só vale a partir do próximo início.
    app.relaunch();
    app.exit(0);
    return resultado;
  });

  // Só a janela do próprio app fala com estes canais.
  const guard = (handler) => async (event, payload) => {
    if (!fromAppWindow(event)) return { error: "origem não autorizada" };
    try {
      return await handler(payload);
    } catch (error) {
      console.error("[vertice] ponte falhou:", error);
      return { error: error.message };
    }
  };

  ipcMain.handle(
    "vertice:atalhos",
    guard(async (mapa) => registrarAtalhos(mapa)),
  );

  // Botões da barra de título própria (janela sem moldura). Fechar passa pelo
  // mesmo caminho do X do sistema: esconde na bandeja.
  // A notificação avisa o que foi apertado; a janela principal abre o chat da sala.
  ipcMain.handle(
    "vertice:notificar",
    guard(async (aviso) => {
      const texto = (valor, max) => String(valor ?? "").trim().slice(0, max);
      const codigo = texto(aviso?.codigoDaSala, 8).toUpperCase();
      if (!/^[A-Z0-9]{1,8}$/.test(codigo)) return { error: "sala inválida" };
      mostrarNotificacao({
        titulo: texto(aviso?.titulo, 60) || "Vértice",
        corpo: texto(aviso?.corpo, 160),
        sala: texto(aviso?.sala, 40),
        codigoDaSala: codigo,
      });
      return { ok: true };
    }),
  );
  ipcMain.on("notificacao:clicar", (evento) => {
    const janela = BrowserWindow.fromWebContents(evento.sender);
    const dados = janela ? avisoDaNotificacao.get(janela) : null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mostrarJanela();
      if (dados) mainWindow.webContents.send("vertice:abrir-sala", dados.codigoDaSala);
    }
    if (janela) fecharNotificacao(janela);
  });
  ipcMain.on("notificacao:fechar", (evento) => {
    const janela = BrowserWindow.fromWebContents(evento.sender);
    if (janela) fecharNotificacao(janela);
  });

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

  ipcMain.handle(
    "vertice:servidor",
    guard(async () => ({
      emUso: appUrl,
      configurado: lerConfig()?.server ?? null,
      embutido: !servidorConfigurado(),
    })),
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
        log("áudio do sistema: exclusão nativa WASAPI ativa");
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
    minWidth: 900,
    minHeight: 620,
    show: false,
    backgroundColor: "#101312",
    title: "Vértice",
    icon: obterIconeDaJanela(),
    // Linux e Windows: sem a moldura do sistema, a página desenha a barra de
    // título (BarraDeTitulo). No macOS fica a nativa, com os botões do sistema.
    frame: !SEM_MOLDURA,
    webPreferences: {
      preload: join(currentDir, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: "no-user-gesture-required",
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools({ mode: "detach" });
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  // A barra de título troca o botão entre maximizar e restaurar.
  for (const [evento, maximizada] of [["maximize", true], ["unmaximize", false]])
    mainWindow.on(evento, () => mainWindow?.webContents.send("vertice:janela-maximizada", maximizada));
  // Links externos (convites, docs) abrem no navegador, não em janelas órfãs.
  // A única janela que a página pode abrir é a do chat destacado: em branco,
  // com nome fixo, e desenhada pela própria página (mesma conexão, mesmo
  // estado). Qualquer outra coisa continua negada.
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
    if (url.startsWith("http")) shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });
  // A janela do chat é filha desta página: sem a principal, ela não tem o que
  // mostrar — e, aberta, impediria o app de terminar.
  const filhas = new Set();
  mainWindow.webContents.on("did-create-window", (janela) => {
    filhas.add(janela);
    janela.on("closed", () => filhas.delete(janela));
  });
  mainWindow.on("close", (evento) => {
    // Sem bandeja (o sistema não tem onde mostrar o ícone), esconder deixaria
    // o app inacessível: aí fechar encerra, como antes.
    if (!saindo && bandeja) {
      evento.preventDefault();
      mainWindow.hide();
      return;
    }
    for (const janela of filhas) janela.close();
  });
  mainWindow.webContents.on(
    "did-fail-load",
    async (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      // Endereço configurado que não abre deixava o aplicativo sem saída: a
      // tela de configuração não voltava, e só editando o arquivo à mão dava
      // para consertar. Agora ela volta, com o motivo escrito.
      if (servidorConfigurado()) {
        log(`servidor configurado não respondeu: ${description} (${code})`);
        mainWindow?.destroy();
        mainWindow = null;
        const escolheu = await abrirConfiguracaoInicial(
          `Não consegui abrir ${url}: ${description}.`,
        );
        if (escolheu) app.relaunch();
        app.exit(0);
        return;
      }
      fail("Vértice não carregou", `${description} (${code}) ao abrir ${url}`);
    },
  );
  mainWindow.webContents.on("render-process-gone", (_event, details) =>
    console.error("[vertice] renderer encerrou:", details.reason),
  );
  // Em desenvolvimento, erro na página aparece no terminal: sem isso um
  // problema no renderer fica invisível para quem está depurando.
  if (!app.isPackaged)
    mainWindow.webContents.on("console-message", (...args) => {
      // A assinatura mudou entre versões do Electron: aceita as duas.
      const evento = args[0];
      const nivel = typeof evento === "object" ? evento.level : args[1];
      const texto = typeof evento === "object" ? evento.message : args[2];
      if (nivel === "error" || nivel === "warning" || nivel >= 2)
        console.error(`[página] ${texto}`);
    });

  // Os roteiros de ponta a ponta observam o estado interno do cliente; ele só
  // é publicado quando a página é aberta assim, nunca em uso normal.
  const urlDaJanela = process.env.VERTICE_TEST_SCRIPT
    ? new URL("?teste=1", appUrl).href
    : appUrl;
  await mainWindow.loadURL(urlDaJanela);
  log("janela pronta");
  await runDevHooks();
  if (isSmokeTest) {
    await Promise.allSettled([stopServer(), systemAudio.stop()]);
    app.exit(0);
  }
}

// Ganchos usados pelos scripts de teste (`pnpm shot`, `pnpm test:audio`).
// Nunca ativos no app empacotado: rodar JS arbitrário vindo do ambiente só faz
// sentido na máquina de quem desenvolve.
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
      // Janela fora de vista, como quando a pessoa transmite um jogo: é aí que
      // o Chromium segura os timers da página.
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
      log(`captura salva em ${file}`);
    }
  }
  // O teste de chamada precisa que este app continue vivo enquanto o segundo
  // cliente conecta; quem o iniciou encerra o processo no fim.
  if ((scriptPath || shotDir) && process.env.VERTICE_TEST_KEEPALIVE !== "1") {
    // `app.exit` não dispara before-quit: desmontar o áudio aqui evita deixar
    // sink e source virtuais carregados no servidor de som.
    await Promise.allSettled([stopServer(), systemAudio.stop()]);
    app.exit(0);
  }
}

// Certificado self-signed em localhost é aceito; qualquer outro host não.
app.on("certificate-error", (event, _contents, url, _error, _cert, callback) => {
  const isLocal =
    url.startsWith(appUrl) && /^https:\/\/(localhost|127\.0\.0\.1)/.test(appUrl);
  if (!isLocal) return callback(false);
  event.preventDefault();
  callback(true);
});

// Notificações do Vértice (estilo Steam): janelinhas próprias, no canto da tela.
const notificacoesAbertas = [];
// Quem foi mostrado com cada janela: o clique precisa saber a sala.
const avisoDaNotificacao = new WeakMap();
const TAMANHO_DA_NOTIFICACAO = { largura: 340, altura: 84 };

// O Electron chama de width/height o que a pilha chama de largura/altura.
const areaDeTrabalho = () => {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  return { x, y, largura: width, altura: height };
};

function reposicionarNotificacoes() {
  const area = areaDeTrabalho();
  notificacoesAbertas.forEach((janela, indice) => {
    if (janela.isDestroyed()) return;
    const { x, y } = posicaoDaPilha({ indice, area, ...TAMANHO_DA_NOTIFICACAO });
    janela.setPosition(x, y, false);
  });
}

function fecharNotificacao(janela) {
  const indice = notificacoesAbertas.indexOf(janela);
  if (indice >= 0) notificacoesAbertas.splice(indice, 1);
  if (!janela.isDestroyed()) janela.close();
  reposicionarNotificacoes();
}

function mostrarNotificacao(aviso) {
  // A mais antiga cede lugar quando a pilha enche.
  while (notificacoesAbertas.length >= MAXIMO_NA_PILHA) fecharNotificacao(notificacoesAbertas[0]);
  const { x, y } = posicaoDaPilha({ indice: 0, area: areaDeTrabalho(), ...TAMANHO_DA_NOTIFICACAO });
  const janela = new BrowserWindow({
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
      preload: join(currentDir, "notificacao-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // A nova fica embaixo (índice 0); as antigas sobem.
  notificacoesAbertas.unshift(janela);
  avisoDaNotificacao.set(janela, aviso);
  reposicionarNotificacoes();
  janela.once("ready-to-show", () => janela.showInactive());
  janela.webContents.once("did-finish-load", () =>
    janela.webContents.send("notificacao:dados", aviso),
  );
  janela.on("closed", () => {
    const indice = notificacoesAbertas.indexOf(janela);
    if (indice >= 0) notificacoesAbertas.splice(indice, 1);
    reposicionarNotificacoes();
  });
  janela.loadFile(join(currentDir, "notificacao.html"), {
    query: { lang: idiomaDesktop },
  });
  // Some sozinha: quem não clicar não fica com a tela cheia de avisos.
  setTimeout(() => {
    if (!janela.isDestroyed()) fecharNotificacao(janela);
  }, 6200);
}

function mostrarJanela() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// Abrir o Vértice de novo (menu de aplicativos) traz de volta a janela, mesmo
// escondida na bandeja — é a saída quando o ícone da bandeja não aparece
// (GNOME sem extensão de bandeja, por exemplo).
app.on("second-instance", mostrarJanela);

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
  } catch (erro) {
    bandeja = null;
    log(`bandeja indisponível (${erro.message}); fechar a janela encerra o app`);
  }
}

app.whenReady().then(async () => {
  idiomaDesktop =
    normalizarIdioma(process.env.VERTICE_IDIOMA) ??
    normalizarIdioma(app.getLocale()) ??
    idiomaDesktop;
  try {
    // Sem a barra de menus (Arquivo, Editar…) no Linux e no Windows: a barra
    // de título própria não tem menus. No macOS o menu do sistema fica — é
    // dele que vêm Cmd+Q e copiar/colar.
    if (SEM_MOLDURA) Menu.setApplicationMenu(null);
    registerBridge();
    if (precisaConfigurar() && !(await abrirConfiguracaoInicial())) {
      app.exit(0);
      return;
    }
    await resolveServer();
    appOrigin = new URL(appUrl).origin;
    configureSession();
    // A bandeja vem antes da janela: um X logo na abertura (página ainda
    // carregando) já tem para onde ir, em vez de encerrar o app.
    montarBandeja();
    await createWindow();
    configurando = false;
  } catch (error) {
    configurando = false;
    fail(traduzir("app.startFailed", {}, idiomaDesktop), error);
  }

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow();
    else mostrarJanela();
  });
});

app.on("window-all-closed", () => {
  if (configurando) return;
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => globalShortcut.unregisterAll());

app.on("before-quit", (event) => {
  saindo = true;
  if (!server && !systemAudio.isRunning()) return;
  event.preventDefault();
  Promise.allSettled([stopServer(), systemAudio.stop()]).then(() => app.quit());
});

process.on("unhandledRejection", (error) =>
  fail("Erro inesperado no Vértice", error),
);
