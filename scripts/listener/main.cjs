// Segundo participante da chamada de teste: abre a mesma página servida pelo
// app, sem a ponte do desktop (é o caminho "navegador"), e mede o que recebe.
const { app, BrowserWindow, session } = require("electron");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

if (process.env.VERTICE_TEST_NO_SANDBOX === "1") {
  app.commandLine.appendSwitch("no-sandbox");
  app.commandLine.appendSwitch("disable-dev-shm-usage");
}

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_c, _p, cb) => cb(true));
  session.defaultSession.setPermissionCheckHandler(() => true);
  const [largura, altura] = (process.env.VERTICE_SIZE || "900x620")
    .split("x")
    .map(Number);
  const win = new BrowserWindow({
    width: largura,
    height: altura,
    webPreferences: { backgroundThrottling: false },
  });
  // ?teste=1 publica a superfície de inspeção do cliente, que é o que os
  // roteiros de medição leem.
  const query = new URLSearchParams({ teste: "1" });
  if (process.env.VERTICE_AUDIO_ONLY === "1") query.set("audio-only", "1");
  await win.loadURL(new URL(`?${query}`, process.env.VERTICE_URL).href);
  if (process.env.VERTICE_HOLD_MS)
    await win.webContents.executeJavaScript(
      `window.VERTICE_HOLD_MS = ${Number(process.env.VERTICE_HOLD_MS)};`,
    );
  // Um prelúdio opcional (código compartilhado entre roteiros) vai colado na
  // frente da medição.
  const measure =
    (process.env.VERTICE_PRELUDE
      ? readFileSync(process.env.VERTICE_PRELUDE, "utf8") + "\n"
      : "") +
    readFileSync(
      join(__dirname, process.env.VERTICE_MEASURE || "measure.js"),
      "utf8",
    );
  try {
    const result = await win.webContents.executeJavaScript(measure, true);
    // A captura vem antes de anunciar o resultado: quem orquestra encerra a
    // chamada assim que lê esta linha, e a tela ficaria sem a transmissão.
    if (process.env.VERTICE_SHOT) {
      const { writeFileSync } = require("node:fs");
      const image = await win.webContents.capturePage();
      writeFileSync(
        join(process.env.VERTICE_SHOT, "vertice-assistindo.png"),
        image.toPNG(),
      );
    }
    console.log("LISTENER " + JSON.stringify(result));
    // O resultado sai primeiro; só depois seguramos a chamada, para o outro
    // lado ser inspecionado com este cliente ainda na sala.
    const segurar = Number(process.env.VERTICE_HOLD_MS || 0);
    if (segurar) await new Promise((resolve) => setTimeout(resolve, segurar));
    app.exit(0);
  } catch (error) {
    console.log("LISTENER " + JSON.stringify({ erro: error.message }));
    app.exit(1);
  }
});
