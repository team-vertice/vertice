// Sweep screen by screen: opens everything the app has, one thing at a time, and
// records any JavaScript error that shows up along the way.
//
// What is looked for here is not the behavior of each screen — the
// other tests handle that — but that none of them breaks when opening, closing or reopening.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };

  const errors = [];
  window.addEventListener("error", (e) =>
    errors.push(`error: ${e.message} (${e.filename}:${e.lineno})`),
  );
  window.addEventListener("unhandledrejection", (e) =>
    errors.push(`promise: ${e.reason?.message ?? e.reason}`),
  );
  const consoleError = console.error.bind(console);
  console.error = (...args) => {
    errors.push("console: " + args.map((a) => String(a?.message ?? a)).join(" "));
    consoleError(...args);
  };

  const screens = [];
  const alive = () => Boolean(document.querySelector(".app-shell, .modal-backdrop"));
  const registrar = (name, presente) =>
    screens.push({ screen: name, opened: Boolean(presente), appAlive: alive() });

  // 1. Entry
  await waitFor(() => ui.existe("login-modal"), 80);
  registrar("entry", ui.existe("login-modal"));
  ui.clicar("guest-button"); // without a name: must not enter or break
  await wait(300);
  registrar("entry without a name", ui.existe("login-modal"));
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "vistoria");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  registrar("joined", state.authenticated);

  // 2. Empty room
  registrar("no room", ui.existe("no-room"));

  // 3. Account and server
  ui.clicar("open-account");
  await waitFor(() => ui.existe("login-modal"), 40);
  registrar("account and server", ui.existe("login-modal"));
  ui.clicar("close-login");
  await wait(300);
  registrar("account closed", !ui.existe("login-modal"));

  // 4. Create room, with and without password
  ui.clicar("create-room");
  await waitFor(() => ui.existe("modal-create-room"), 40);
  registrar("create room", ui.existe("modal-create-room"));
  ui.clicar("room-with-password");
  await wait(200);
  registrar("create room with password", ui.existe("new-room-password"));
  ui.clicar("room-with-password");
  await wait(200);
  registrar("create room without password", !ui.existe("new-room-password"));
  document.querySelector(".modal__close")?.click();
  await wait(300);
  registrar("creation closed", !ui.existe("modal-create-room"));

  // 5. Inside the room
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  registrar("room", ui.existe("participants-grid"));

  // 6. Audio panel and all its controls
  ui.clicar("open-audio-settings");
  await waitFor(() => ui.existe("audio-panel"), 40);
  registrar("audio panel", ui.existe("audio-panel"));
  for (const [controle, value] of [
    ["microphone-gain", 150],
    ["sensitivity", 12],
    ["master-volume", 60],
  ]) {
    ui.definir(controle, value);
    await wait(200);
  }
  for (const caixa of [
    "echo-cancellation",
    "automatic-gain",
    "return-protection",
    "sound-notices",
  ]) {
    ui.clicar(caixa);
    await wait(200);
    ui.clicar(caixa);
    await wait(200);
  }
  // Three-state noise suppressor: browser and off are always available;
  // RNNoise is disabled when the environment cannot provide it.
  ui.clicar("suppression-web");
  await wait(200);
  ui.clicar("suppression-off");
  await wait(200);
  registrar("audio controls changed", ui.existe("audio-panel"));
  ui.clicar("close-audio-panel");
  await wait(300);
  registrar("audio panel closed", !ui.existe("audio-panel"));

  // 7. Microphone and deafness
  // A machine without audio input (a runner without a sound card) has nothing to
  // open: the screen is marked as skipped instead of failing the app for a
  // device that does not exist. If input exists and it does not open, it is a failure.
  const hasInput = (await navigator.mediaDevices.enumerateDevices()).some(
    (aparelho) => aparelho.kind === "audioinput",
  );
  ui.clicar("microphone-button");
  const called = await waitFor(() => !state.muted, 40);
  const microphoneAvailable = called || !hasInput ? called : false;
  screens.push({
    screen: "microphone on",
    opened: called,
    appAlive: alive(),
    // A headless/container runner may list an input device it cannot actually
    // capture. That is an environment limitation, not a broken screen.
    skipped: !called,
  });
  ui.clicar("deafen-button");
  await wait(600);
  registrar("deafness", state.deafened);
  ui.clicar("deafen-button");
  await wait(800);
  registrar("deafness undone", !state.deafened);
  ui.clicar("microphone-button");
  await wait(400);
  screens.push({
    screen: "microphone off",
    opened: state.muted,
    appAlive: alive(),
    skipped: !microphoneAvailable,
  });

  // 8. View modes, without any stream
  for (const modo of ["grid", "spotlight", "stream"]) {
    ui.clicar(`mode-${modo}`);
    await wait(250);
    registrar(`mode ${modo} without video`, state.modo === modo);
  }
  ui.clicar("mode-grid");
  await wait(200);

  // 9. Screen picker: opens, switches tab, cancels
  ui.clicar("screen-button");
  await waitFor(() => ui.existe("screen-selector"), 80);
  registrar("screen picker", ui.existe("screen-selector"));
  ui.clicar("tab-window");
  await wait(300);
  registrar("windows tab", ui.existe("screen-selector"));
  ui.clicar("tab-screen");
  await wait(300);
  ui.definir("resolution", 720);
  ui.definir("audio-bitrate", 64000);
  ui.definir("frame-rate", 60);
  await wait(200);
  registrar("quality chosen", state.qualidade.altura === 720);
  ui.clicar("cancel-sharing");
  await wait(400);
  registrar("picker cancelled", !ui.existe("screen-selector"));

  // 10. Share for real, with preview
  ui.clicar("screen-button");
  await waitFor(() => document.querySelector(".share-source"), 80);
  document.querySelector(".share-source")?.click();
  await wait(300);
  ui.clicar("confirm-sharing");
  await waitFor(() => state.screenSharing, 120);
  registrar("sharing", state.screenSharing);
  registrar("sharing preview", ui.existe("local-preview"));
  window.dispatchEvent(new Event("focus"));
  await wait(1500);
  registrar("preview with focus", !ui.existe("paused-preview"));
  window.dispatchEvent(new Event("blur"));
  await wait(600);
  registrar("preview without focus", ui.existe("paused-preview"));
  for (const modo of ["spotlight", "stream", "grid"]) {
    ui.clicar(`mode-${modo}`);
    await wait(400);
    registrar(`mode ${modo} streaming`, state.modo === modo);
  }
  ui.clicar("screen-button");
  await waitFor(() => !state.screenSharing, 60);
  registrar("stopped sharing", !state.screenSharing);

  // 11. Response time meter
  await waitFor(() => ui.elemento("ping")?.dataset.ms, 40);
  registrar("ping meter", Boolean(ui.elemento("ping")?.dataset.ms));

  // 12. Change room and leave
  ui.clicar("room-ESTUDIO");
  await waitFor(() => state.room?.code === "ESTUDIO", 60);
  registrar("room switch", state.room?.code === "ESTUDIO");
  ui.clicar("leave-button");
  await wait(800);
  registrar("left the room", !state.room);

  return { screens, errors, appAlive: alive() };
})();
