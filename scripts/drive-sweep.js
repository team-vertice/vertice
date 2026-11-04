// Sweep screen by screen: opens everything the app has, one thing at a time, and
// records any JavaScript error that shows up along the way.
//
// What is looked for here is not the behavior of each screen — the
// other tests handle that — but that none of them breaks when opening, closing or reopening.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };

  const erros = [];
  window.addEventListener("error", (e) =>
    erros.push(`erro: ${e.message} (${e.filename}:${e.lineno})`),
  );
  window.addEventListener("unhandledrejection", (e) =>
    erros.push(`promessa: ${e.reason?.message ?? e.reason}`),
  );
  const consoleErro = console.error.bind(console);
  console.error = (...args) => {
    erros.push("console: " + args.map((a) => String(a?.message ?? a)).join(" "));
    consoleErro(...args);
  };

  const telas = [];
  const vivo = () => Boolean(document.querySelector(".app-shell, .modal-backdrop"));
  const registrar = (name, presente) =>
    telas.push({ tela: name, abriu: Boolean(presente), appVivo: vivo() });

  // 1. Entry
  registrar("entry", ui.existe("modal-entrada"));
  ui.clicar("botao-visitante"); // without a name: must not enter or break
  await wait(300);
  registrar("entry without a name", ui.existe("modal-entrada"));
  ui.definir("entrada-nome", "vistoria");
  ui.clicar("botao-visitante");
  await waitFor(() => state.authenticated);
  registrar("joined", state.authenticated);

  // 2. Empty room
  registrar("no room", ui.existe("sem-sala"));

  // 3. Account and server
  ui.clicar("abrir-conta");
  await wait(400);
  registrar("account and server", ui.existe("modal-entrada"));
  ui.clicar("fechar-entrada");
  await wait(300);
  registrar("account closed", !ui.existe("modal-entrada"));

  // 4. Create room, with and without password
  ui.clicar("criar-sala");
  await wait(300);
  registrar("create room", ui.existe("modal-criar-sala"));
  ui.clicar("sala-com-senha");
  await wait(200);
  registrar("create room with password", ui.existe("senha-da-nova-sala"));
  ui.clicar("sala-com-senha");
  await wait(200);
  registrar("create room without password", !ui.existe("senha-da-nova-sala"));
  document.querySelector(".modal__fechar")?.click();
  await wait(300);
  registrar("creation closed", !ui.existe("modal-criar-sala"));

  // 5. Inside the room
  ui.clicar("sala-PATIO");
  await waitFor(() => state.room);
  registrar("room", ui.existe("grade-de-participantes"));

  // 6. Audio panel and all its controls
  ui.clicar("botao-ajustes-de-audio");
  await wait(400);
  registrar("audio panel", ui.existe("painel-de-audio"));
  for (const [controle, value] of [
    ["ganho-do-microfone", 150],
    ["sensibilidade", 12],
    ["volume-geral", 60],
  ]) {
    ui.definir(controle, value);
    await wait(200);
  }
  for (const caixa of [
    "cancelamento-de-eco",
    "ganho-automatico",
    "protecao-de-retorno",
    "avisos-sonoros",
  ]) {
    ui.clicar(caixa);
    await wait(200);
    ui.clicar(caixa);
    await wait(200);
  }
  // Three-state noise suppressor: browser and off are always available;
  // RNNoise is disabled when the environment cannot provide it.
  ui.clicar("supressao-web");
  await wait(200);
  ui.clicar("supressao-off");
  await wait(200);
  registrar("audio controls changed", ui.existe("painel-de-audio"));
  ui.clicar("botao-ajustes-de-audio");
  await wait(300);
  registrar("audio panel closed", !ui.existe("painel-de-audio"));

  // 7. Microphone and deafness
  // A machine without audio input (a runner without a sound card) has nothing to
  // open: the screen is marked as skipped instead of failing the app for a
  // device that does not exist. If input exists and it does not open, it is a failure.
  const temEntrada = (await navigator.mediaDevices.enumerateDevices()).some(
    (aparelho) => aparelho.kind === "audioinput",
  );
  ui.clicar("botao-microfone");
  const called = await waitFor(() => !state.muted, 40);
  telas.push({
    tela: "microfone ligado",
    abriu: called,
    appVivo: vivo(),
    pulado: !called && !temEntrada,
  });
  ui.clicar("botao-surdez");
  await wait(600);
  registrar("deafness", state.deafened);
  ui.clicar("botao-surdez");
  await wait(800);
  registrar("deafness undone", !state.deafened);
  ui.clicar("botao-microfone");
  await wait(400);
  registrar("microphone off", state.muted);

  // 8. View modes, without any stream
  for (const modo of ["grade", "destaque", "transmissao"]) {
    ui.clicar(`modo-${modo}`);
    await wait(250);
    registrar(`mode ${modo} without video`, state.modo === modo);
  }
  ui.clicar("modo-grade");
  await wait(200);

  // 9. Screen picker: opens, switches tab, cancels
  ui.clicar("botao-tela");
  await waitFor(() => ui.existe("seletor-de-tela"), 80);
  registrar("screen picker", ui.existe("seletor-de-tela"));
  ui.clicar("aba-window");
  await wait(300);
  registrar("windows tab", ui.existe("seletor-de-tela"));
  ui.clicar("aba-screen");
  await wait(300);
  ui.definir("resolucao", 720);
  ui.definir("bitrate-do-audio", 64000);
  ui.definir("taxa-de-quadros", 60);
  await wait(200);
  registrar("quality chosen", state.qualidade.altura === 720);
  ui.clicar("cancelar-compartilhamento");
  await wait(400);
  registrar("picker cancelled", !ui.existe("seletor-de-tela"));

  // 10. Share for real, with preview
  ui.clicar("botao-tela");
  await waitFor(() => document.querySelector(".share-source"), 80);
  document.querySelector(".share-source")?.click();
  await wait(300);
  ui.clicar("confirmar-compartilhamento");
  await waitFor(() => state.screenSharing, 120);
  registrar("sharing", state.screenSharing);
  registrar("sharing preview", ui.existe("previa-local"));
  window.dispatchEvent(new Event("focus"));
  await wait(1500);
  registrar("preview with focus", !ui.existe("previa-pausada"));
  window.dispatchEvent(new Event("blur"));
  await wait(600);
  registrar("preview without focus", ui.existe("previa-pausada"));
  for (const modo of ["destaque", "transmissao", "grade"]) {
    ui.clicar(`modo-${modo}`);
    await wait(400);
    registrar(`mode ${modo} streaming`, state.modo === modo);
  }
  ui.clicar("botao-tela");
  await waitFor(() => !state.screenSharing, 60);
  registrar("stopped sharing", !state.screenSharing);

  // 11. Response time meter
  await waitFor(() => ui.elemento("ping")?.dataset.ms, 40);
  registrar("ping meter", Boolean(ui.elemento("ping")?.dataset.ms));

  // 12. Change room and leave
  ui.clicar("sala-ESTUDIO");
  await waitFor(() => state.room?.code === "ESTUDIO", 60);
  registrar("room switch", state.room?.code === "ESTUDIO");
  ui.clicar("botao-sair");
  await wait(800);
  registrar("left the room", !state.room);

  return { telas, erros, appVivo: vivo() };
})();
