// Webview script for the Vértice Temas side panel.
(function () {
  const vscode = acquireVsCodeApi();
  const SOUND_LABELS = {
    join: "Entrar",
    move: "Mover",
    leave: "Sair",
    micOn: "Microfone ligado",
    micOff: "Microfone desligado",
    deafenOn: "Ensurdar",
    deafenOff: "Restaurar áudio",
    screen: "Compartilhar tela",
    shake: "Chacoalhar",
    notification: "Notificação",
  };

  let currentTab = "images";
  let currentState = null;
  let audio = null;
  let playingUri = null;

  const $ = (id) => document.getElementById(id);

  function formatSize(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function post(message) {
    vscode.postMessage(message);
  }

  function stopAudio() {
    if (audio) {
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
      audio = null;
    }
    playingUri = null;
  }

  function togglePlay(uri) {
    if (playingUri === uri && audio) {
      stopAudio();
      render(currentState);
      return;
    }
    stopAudio();
    audio = new Audio(uri);
    playingUri = uri;
    audio.addEventListener("ended", () => {
      stopAudio();
      render(currentState);
    });
    audio.addEventListener("error", () => {
      stopAudio();
      render(currentState);
    });
    audio.play().catch(() => {
      stopAudio();
      render(currentState);
    });
    render(currentState);
  }

  function renderThemes(state) {
    const select = $("theme-select");
    select.replaceChildren();
    if (!state.themes || state.themes.length === 0) {
      const option = el("option", "", "Nenhum tema no repositório");
      option.value = "";
      select.append(option);
      select.disabled = true;
      return;
    }
    select.disabled = false;
    for (const theme of state.themes) {
      const option = el("option", "", `${theme.name} · ${theme.folder}`);
      option.value = theme.themeId;
      option.selected = theme.themeId === state.activeThemeId;
      select.append(option);
    }
  }

  function renderImages(theme) {
    const container = $("tab-content");
    container.replaceChildren();
    const convert = el(
      "button",
      "btn accent wide extract-base64",
      "⇄ Converter Base64 em imagens",
    );
    convert.id = "btn-extract-base64";
    convert.title =
      "Extrair imagens data:image/...;base64 do CSS para a pasta images/ e trocar por url([n])";
    container.append(convert);
    if (!theme.images.length) {
      container.append(el("p", "empty", "Nenhuma imagem em images/."));
      return;
    }
    const list = el("div", "image-list");
    for (const image of theme.images) {
      const item = el("article", "item");
      const thumb = el("img", "thumb");
      thumb.src = image.uri;
      thumb.alt = image.name;
      thumb.loading = "lazy";
      item.append(thumb);
      const body = el("div", "item-body");
      const head = el("div", "item-head");
      head.append(el("span", "badge index", `[${image.index}]`));
      head.append(el("strong", "name", image.name));
      body.append(head);
      body.append(el("span", "meta", `${image.mime} · ${formatSize(image.size)}`));
      const button = el("button", "btn primary", `Usar no CSS (url([${image.index}]))`);
      button.addEventListener("click", () =>
        post({ type: "insertImage", index: image.index }),
      );
      body.append(button);
      item.append(body);
      list.append(item);
    }
    container.append(list);
  }

  function renderSounds(theme) {
    const container = $("tab-content");
    container.replaceChildren();
    if (!theme.sounds.length) {
      container.append(el("p", "empty", "Nenhum som em sounds/."));
      return;
    }
    const list = el("div", "sound-list");
    for (const sound of theme.sounds) {
      const item = el("article", "sound-item");
      const head = el("div", "item-head");
      head.append(el("strong", "name", SOUND_LABELS[sound.slot] || sound.slot));
      head.append(el("span", "badge", `[${sound.slot}]`));
      const badge = el(
        "span",
        `badge ${sound.kind === "custom" ? "custom" : "default"}`,
        sound.kind === "custom" ? "Personalizado" : "Padrão",
      );
      head.append(badge);
      item.append(head);
      item.append(
        el("span", "meta", `${sound.file} · ${formatSize(sound.size)}`),
      );
      const actions = el("div", "actions");
      const play = el(
        "button",
        "btn",
        playingUri === sound.uri ? "Parar" : "Ouvir",
      );
      play.disabled = !sound.uri;
      play.addEventListener("click", () => togglePlay(sound.uri));
      actions.append(play);
      const replace = el("button", "btn", "Substituir…");
      replace.addEventListener("click", () =>
        post({ type: "replaceSound", slot: sound.slot }),
      );
      actions.append(replace);
      if (sound.kind === "custom") {
        const reset = el("button", "btn", "Usar padrão");
        reset.addEventListener("click", () =>
          post({ type: "defaultSound", slot: sound.slot }),
        );
        actions.append(reset);
      }
      item.append(actions);
      list.append(item);
    }
    container.append(list);
  }

  function render(state) {
    currentState = state;
    renderThemes(state);
    $("repo-path").textContent = state.repoDir || "";
    const hasTheme = Boolean(state.theme);
    $("empty-state").hidden = hasTheme;
    $("theme-body").hidden = !hasTheme;
    const actions = $("theme-actions");
    if (actions) actions.hidden = !hasTheme;
    const openRepo = $("btn-open-repo");
    if (openRepo) openRepo.hidden = state.inThemesWorkspace !== false;
    for (const id of ["btn-save", "btn-rename", "btn-delete"]) {
      const button = $(id);
      if (button) button.disabled = !hasTheme;
    }
    const theme = state.theme;
    if (!theme) return;

    const title = $("theme-title");
    title.replaceChildren();
    title.append(el("span", "theme-name", theme.name));
    title.append(el("span", "badge rev", `rev ${theme.revision}`));
    const status = $("status");
    if (theme.dirty) {
      status.textContent = "Alterações locais: Ctrl+S salva no Vértice";
      status.className = "status pending";
    } else if (theme.pending) {
      status.textContent = "Alterações na prévia: Ctrl+S ou Salvar confirma";
      status.className = "status pending";
    } else {
      status.textContent = state.connected
        ? "Sincronizado com o Vértice"
        : "Sem sessão ativa com o Vértice";
      status.className = "status ok";
    }

    const errors = $("errors");
    errors.replaceChildren();
    for (const error of state.errors || []) {
      errors.append(el("div", "error", `⚠ ${error.message || error}`));
    }

    for (const tab of document.querySelectorAll(".tab")) {
      tab.classList.toggle("active", tab.dataset.tab === currentTab);
    }
    if (currentTab === "images") renderImages(theme);
    else renderSounds(theme);
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.id === "btn-new") post({ type: "new" });
    else if (target.id === "btn-predefined") post({ type: "predefined" });
    else if (target.id === "btn-duplicate") post({ type: "duplicate" });
    else if (target.id === "btn-save") post({ type: "save" });
    else if (target.id === "btn-rename") post({ type: "renameTheme" });
    else if (target.id === "btn-delete") post({ type: "deleteTheme" });
    else if (target.id === "btn-open-repo") post({ type: "openThemesFolder" });
    else if (target.id === "btn-extract-base64")
      post({ type: "extractBase64" });
    else if (target.id === "btn-refresh") post({ type: "refresh" });
    else if (target.classList.contains("tab")) {
      currentTab = target.dataset.tab === "sounds" ? "sounds" : "images";
      render(currentState);
      post({ type: "tab", tab: currentTab });
    }
  });

  $("theme-select").addEventListener("change", (event) => {
    const value = event.target.value;
    if (value) post({ type: "selectTheme", themeId: value });
  });

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (message?.type === "state") render(message.state);
    if (message?.type === "error") {
      const errors = $("errors");
      errors.append(el("div", "error", `⚠ ${message.message}`));
    }
  });

  post({ type: "ready" });
})();
