// Second test call participant: Opens the same page served by the app, without the desktop
// bridge (it's the "browser" way), and measures what it receives.
const { app, BrowserWindow, session } = require("electron");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_c, _p, cb) => cb(true));
  session.defaultSession.setPermissionCheckHandler(() => true);
  const [width, height] = (process.env.VERTICE_SIZE || "900x620")
    .split("x")
    .map(Number);
  const win = new BrowserWindow({
    width: width,
    height: height,
    webPreferences: { backgroundThrottling: false },
  });
  if (process.env.VERTICE_UA)
    win.webContents.setUserAgent(process.env.VERTICE_UA);
  // ?test=1 publishes the client inspection surface, which is what measurement scripts read.
  const query = new URLSearchParams({ teste: "1" });
  if (process.env.VERTICE_AUDIO_ONLY === "1") query.set("audio-only", "1");
  await win.loadURL(new URL(`?${query}`, process.env.VERTICE_URL).href);
  if (process.env.VERTICE_HOLD_MS)
    await win.webContents.executeJavaScript(
      `window.VERTICE_HOLD_MS = ${Number(process.env.VERTICE_HOLD_MS)};`,
    );
  // An optional prelude (code shared between scripts) is pasted into the front of the
  // measurement.
  // The test surface is published by a React effect; wait for it before reading.
  const readyUntil = Date.now() + 20000;
  while (Date.now() < readyUntil) {
    const ready = await win.webContents
      .executeJavaScript("Boolean(window.ui && window.state)", true)
      .catch(() => false);
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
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
    // The capture comes before announcing the result: whoever orchestrates ends the called as
    // soon as it reads this line, and the screen would be left without the transmission.
    if (process.env.VERTICE_SHOT) {
      const { writeFileSync } = require("node:fs");
      const image = await win.webContents.capturePage();
      writeFileSync(
        join(process.env.VERTICE_SHOT, "vertice-assistindo.png"),
        image.toPNG(),
      );
    }
    console.log("LISTENER " + JSON.stringify(result));
    // The result comes out first; only then do we hold the call, for each other side be
    // inspected with this client still in the room.
    const segurar = Number(process.env.VERTICE_HOLD_MS || 0);
    if (segurar) await new Promise((resolve) => setTimeout(resolve, segurar));
    app.exit(0);
  } catch (error) {
    console.log("LISTENER " + JSON.stringify({ error: error.message }));
    app.exit(1);
  }
});
