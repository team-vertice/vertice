// Seletor de fontes de compartilhamento, inclusive o bridge do Electron.

async function openSharePicker() {
  const [sourcesResult, audioResult] = await Promise.all([
    bridge.listSources(),
    bridge.listAudioOutputs(),
  ]);
  if (sourcesResult?.error || !sourcesResult?.sources?.length) {
    showToast("Não consegui listar as telas disponíveis.");
    return null;
  }
  share.sources = sourcesResult.sources;
  share.outputs = audioResult?.outputs || [];
  share.audioMode = audioResult?.mode || "unsupported";
  share.audioAvailable = Boolean(audioResult?.available);
  share.audioExcludesSelf = Boolean(audioResult?.excludesSelf);
  share.kind = share.sources.some((source) => source.kind === "screen")
    ? "screen"
    : "window";
  share.selectedId = null;

  elements.shareAudioToggle.checked = share.audioAvailable;
  elements.shareAudioToggle.disabled = !share.audioAvailable;
  elements.shareAudioNote.textContent = share.audioAvailable
    ? share.audioExcludesSelf
      ? "sem o som da própria chamada, então não dá eco"
      : "o som do app é cortado enquanto ele toca, para não dar eco"
    : share.audioMode === "virtual-source"
      ? "indisponível: PipeWire/PulseAudio não respondeu"
      : "seu sistema não permite capturar o som do PC";

  elements.shareResolution.value = String(state.qualidade.altura);
  elements.shareFrameRate.value = String(state.qualidade.fps);
  elements.shareAudioBitrate.value = String(state.qualidade.audio);
  elements.shareAudioOutput.innerHTML = share.outputs
    .map(
      (output) =>
        `<option value="${escapeHtml(output.id)}"${output.isDefault ? " selected" : ""}>${escapeHtml(output.name)}</option>`,
    )
    .join("");
  syncShareAudioFields();
  renderShareTabs();
  renderShareSources();

  elements.shareBackdrop.hidden = false;
  document.addEventListener("keydown", handleShareKeys);
  elements.shareSources.focus();

  return new Promise((resolve) => {
    share.resolve = resolve;
  });
}

function closeSharePicker(result) {
  elements.shareBackdrop.hidden = true;
  document.removeEventListener("keydown", handleShareKeys);
  const resolve = share.resolve;
  share.resolve = null;
  resolve?.(result);
  elements.screenButton.focus();
}

function handleShareKeys(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    closeSharePicker(null);
    return;
  }
  if (event.key === "Enter" && share.selectedId) {
    event.preventDefault();
    confirmSharePicker();
  }
}

function confirmSharePicker() {
  if (!share.selectedId) return;
  state.qualidade = {
    altura: Number(elements.shareResolution.value),
    fps: Number(elements.shareFrameRate.value),
    audio: Number(elements.shareAudioBitrate.value),
  };
  try {
    localStorage.setItem("vertice-qualidade", JSON.stringify(state.qualidade));
  } catch {
    /* sem persistência no modo privado */
  }
  const withSystemAudio =
    elements.shareAudioToggle.checked && share.audioAvailable;
  closeSharePicker({
    sourceId: share.selectedId,
    withSystemAudio,
    outputId: withSystemAudio ? elements.shareAudioOutput.value : null,
  });
}

function syncShareAudioFields() {
  // A escolha de saída só existe no caminho Linux (source virtual).
  elements.shareOutputField.hidden =
    share.audioMode !== "virtual-source" ||
    !share.outputs.length ||
    !elements.shareAudioToggle.checked;
}

function renderShareTabs() {
  document.querySelectorAll(".share-tab").forEach((tab) => {
    const active = tab.dataset.shareKind === share.kind;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
}

function renderShareSources() {
  const visible = share.sources.filter((source) => source.kind === share.kind);
  if (!visible.length) {
    elements.shareSources.innerHTML = `<p class="share-empty">Nenhuma ${share.kind === "screen" ? "tela" : "janela"} disponível.</p>`;
    return;
  }
  elements.shareSources.innerHTML = visible
    .map(
      (source) => `
      <button type="button" class="share-source" role="option" data-source-id="${escapeHtml(source.id)}" aria-selected="${String(source.id === share.selectedId)}">
        ${source.thumbnail ? `<img src="${source.thumbnail}" alt="" />` : '<span class="share-source-empty"></span>'}
        <span class="share-source-name">
          ${source.icon ? `<img src="${source.icon}" alt="" />` : ""}
          <span title="${escapeHtml(source.name)}">${escapeHtml(source.name)}</span>
        </span>
      </button>`,
    )
    .join("");
  elements.shareSources.querySelectorAll(".share-source").forEach((button) =>
    button.addEventListener("click", () => {
      share.selectedId = button.dataset.sourceId;
      renderShareSources();
      elements.shareConfirm.disabled = false;
    }),
  );
  elements.shareConfirm.disabled = !share.selectedId;
}

async function replaceTracks() {
  for (const peer of state.peers.values())
    if (peer.connection) await addLocalTracks(peer.connection);
}

Object.assign(globalThis, {
  openSharePicker,
  closeSharePicker,
  handleShareKeys,
  confirmSharePicker,
  syncShareAudioFields,
  renderShareTabs,
  renderShareSources,
  replaceTracks,
});
