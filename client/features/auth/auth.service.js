// Autenticação e configuração do servidor no desktop.

function setAuthMode(mode) {
  state.authMode = mode;
  document
    .querySelectorAll(".auth-tab")
    .forEach((tab) =>
      tab.classList.toggle("active", tab.dataset.auth === mode),
    );
  elements.guestFields.hidden = mode !== "guest";
  elements.accountFields.hidden = mode !== "account";
  elements.guestButton.hidden = mode !== "guest";
}

function authenticate(type) {
  if (type === "guest") {
    const payload = { type: "guest", name: elements.nameInput.value.trim() };
    // Guardado só em memória, para nos reapresentarmos após uma reconexão.
    state.credentials = payload;
    return send(payload);
  }
  const payload = {
    type,
    username: elements.usernameInput.value.trim(),
    password: elements.passwordInput.value,
  };
  state.credentials = { ...payload, type: "login" };
  send(payload);
}

async function mostrarConfiguracaoDeServidor() {
  if (!bridge?.servidor) return;
  const info = await bridge.servidor();
  if (info?.error) return;
  elements.serverSettings.hidden = false;
  elements.serverInput.value = info.configurado || "";
  elements.serverHint.textContent = info.embutido
    ? `Usando o servidor desta máquina (${info.emUso}).`
    : `Conectado em ${info.emUso}.`;
}

async function salvarServidor(endereco) {
  const resposta = await bridge.definirServidor(endereco);
  // Quando dá certo o app reinicia sozinho; só o erro volta para cá.
  if (resposta?.error) {
    elements.serverHint.textContent = resposta.error;
    elements.serverInput.focus();
  }
}

Object.assign(globalThis, {
  setAuthMode,
  authenticate,
  mostrarConfiguracaoDeServidor,
  salvarServidor,
});
