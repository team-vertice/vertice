import { initializeState } from "../shared/state/app-state.js";
import { initializeElements } from "../shared/dom/elements.js";

export function startApp() {
  initializeState();
  initializeElements();

  elements.nameForm.addEventListener("submit", (event) => {
    event.preventDefault();
    // Enter na aba "Conta" entrava como visitante com nome vazio.
    authenticate(state.authMode === "account" ? "login" : "guest");
  });
  document
    .querySelectorAll(".auth-tab")
    .forEach((tab) =>
      tab.addEventListener("click", () => setAuthMode(tab.dataset.auth)),
    );
  elements.registerButton.addEventListener("click", () =>
    authenticate("register"),
  );
  elements.loginButton.addEventListener("click", () => authenticate("login"));
  elements.muteButton.addEventListener("click", toggleMicrophone);
  elements.screenButton.addEventListener("click", toggleScreen);
  elements.leaveButton.addEventListener("click", leaveRoom);
  elements.createRoomButton.addEventListener("click", createRoom);
  elements.roomCodeButton.addEventListener("click", async () => {
    if (state.room) {
      await navigator.clipboard?.writeText(state.room.code);
      showToast(`Código ${state.room.code} copiado.`);
    }
  });
  elements.inviteButton.addEventListener("click", async () => {
    if (state.room) {
      await navigator.clipboard?.writeText(
        `${location.origin}/#${state.room.code}`,
      );
      showToast("Convite copiado.");
    }
  });
  elements.settingsButton.addEventListener("click", () => {
    elements.modalBackdrop.hidden = false;
    setAuthMode("guest");
    elements.nameInput.value = state.name;
    elements.nameInput.focus();
    mostrarConfiguracaoDeServidor();
  });

  // A troca de servidor só existe no app desktop: no navegador, o servidor é
  // aquele que serviu a página.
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

  elements.serverSave?.addEventListener("click", () =>
    salvarServidor(elements.serverInput.value.trim()),
  );
  elements.serverLocal?.addEventListener("click", () => salvarServidor(null));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!elements.audioPanel.hidden || !elements.volumePanel.hidden)
      return fecharPaineis();
    if (elements.modalBackdrop.hidden || !state.authenticated) return;
    elements.modalBackdrop.hidden = true;
  });
  elements.joinRoomForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const code = elements.joinCodeInput.value.trim();
    if (code) joinRoom(code);
  });
  document.querySelectorAll(".share-tab").forEach((tab) =>
    tab.addEventListener("click", () => {
      share.kind = tab.dataset.shareKind;
      share.selectedId = null;
      renderShareTabs();
      renderShareSources();
    }),
  );
  elements.shareAudioToggle.addEventListener("change", syncShareAudioFields);
  elements.shareConfirm.addEventListener("click", confirmSharePicker);
  elements.shareCancel.addEventListener("click", () => closeSharePicker(null));
  elements.shareClose.addEventListener("click", () => closeSharePicker(null));
  elements.shareBackdrop.addEventListener("pointerdown", (event) => {
    if (event.target === elements.shareBackdrop) closeSharePicker(null);
  });
  elements.closeModal?.addEventListener("click", () => {
    if (state.authenticated) elements.modalBackdrop.hidden = true;
    else showToast("Escolha um nome para entrar.");
  });

  elements.deafenButton.addEventListener("click", alternarSurdez);
  elements.audioSettingsButton.addEventListener("click", abrirPainelDeAudio);
  elements.micGain.addEventListener("input", () =>
    definirGanhoDoMicrofone(Number(elements.micGain.value) / 100),
  );
  elements.micSensitivity.addEventListener("input", () =>
    definirSensibilidade(Number(elements.micSensitivity.value) / 100),
  );
  elements.feedbackGuard.addEventListener("change", () => {
    state.protecaoExtra = elements.feedbackGuard.checked;
    try {
      localStorage.setItem(
        "vertice-protecao-retorno",
        state.protecaoExtra ? "1" : "0",
      );
    } catch {
      /* sem persistência no modo privado */
    }
    if (state.screenSharing) showToast("Vale no próximo compartilhamento.");
  });
  elements.masterVolume.addEventListener("input", () =>
    definirVolumeGeral(Number(elements.masterVolume.value) / 100),
  );
  [
    ["noiseSuppression", elements.noiseSuppression],
    ["echoCancellation", elements.echoCancellation],
    ["autoGainControl", elements.autoGainControl],
  ].forEach(([chave, campo]) =>
    campo.addEventListener("change", () => {
      state.micPrefs[chave] = campo.checked;
      aplicarPreferenciasDoMicrofone();
    }),
  );
  [elements.volumeVoice, elements.volumeStream, elements.volumeMute].forEach(
    (campo) => campo.addEventListener("input", ajustarVolumeDoPeer),
  );
  document
    .querySelectorAll(".view-button")
    .forEach((botao) =>
      botao.addEventListener("click", () =>
        definirModoDeVisualizacao(botao.dataset.view),
      ),
    );
  document.addEventListener("pointerdown", (evento) => {
    if (elements.audioPanel.hidden && elements.volumePanel.hidden) return;
    if (
      evento.target.closest(
        ".floating-panel, [data-volume-peer], [data-media-volume], #audioSettingsButton",
      )
    )
      return;
    fecharPaineis();
  });
  window.addEventListener("resize", fecharPaineis);
  document.addEventListener("fullscreenchange", () =>
    document.body.classList.toggle(
      "em-tela-cheia",
      Boolean(document.fullscreenElement),
    ),
  );

  document.addEventListener("pointerdown", unlockRemoteAudio, {
    passive: true,
  });
  document.addEventListener("keydown", unlockRemoteAudio, { passive: true });

  window.addEventListener("beforeunload", () => {
    send({ type: "leave-room" });
    state.socket?.close();
  });
  definirModoDeVisualizacao(
    localStorage.getItem("vertice-visualizacao") || "grade",
    false,
  );
  definirGanhoDoMicrofone(state.micGain);
  definirVolumeGeral(state.masterVolume);
  elements.profileName.textContent =
    localStorage.getItem("vertice-name") || "visitante";
  renderParticipants();
  connect();
}
