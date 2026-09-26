// Presença local e estado visual dos participantes.

function renderParticipants() {
  const people = [
    {
      id: "local",
      name: state.name || "visitante",
      initials: getInitials(state.name || "visitante"),
      muted: state.muted,
      screenSharing: state.screenSharing,
      local: true,
    },
    ...state.peers.values(),
  ];
  elements.participantCount.textContent = people.length;
  elements.participantWord.textContent =
    people.length === 1 ? "pessoa na sala" : "pessoas na sala";
  elements.participantGrid.innerHTML = people
    .map((person, index) => {
      const ajustes = person.local ? null : volumesDe(person.name);
      const volume = ajustes
        ? ajustes.silenciado
          ? "silenciado por você"
          : Math.round((ajustes.voz ?? 1) * 100) !== 100
            ? `voz em ${Math.round((ajustes.voz ?? 1) * 100)}%`
            : ""
        : "";
      const estado = person.deafened
        ? "sem ouvir ninguém"
        : person.screenSharing
          ? "compartilhando tela"
          : person.muted
            ? "microfone desligado"
            : "microfone ativo";
      return `<article class="participant ${state.seenParticipants.has(person.id) ? "" : "is-new"} ${person.local && !person.muted ? "is-speaking" : ""} ${ajustes?.silenciado ? "is-silenced" : ""}">
          <div class="avatar ${person.local ? "avatar-coral" : colors[index % colors.length]}">${escapeHtml(person.initials)}</div>
          ${person.local && !person.muted ? '<div class="speaking-wave"><i></i><i></i><i></i></div>' : ""}
          ${person.local ? "" : `<button type="button" class="participant-volume" data-volume-peer="${escapeHtml(person.id)}" title="Volume de ${escapeHtml(person.name)}" aria-label="Volume de ${escapeHtml(person.name)}">${ajustes?.silenciado ? "⊘" : "◍"}</button>`}
          <strong class="participant-name">${escapeHtml(person.name)}${person.local ? " (você)" : ""}</strong>
          <span class="participant-state">${estado}${volume ? ` · ${volume}` : ""}</span>
        </article>`;
    })
    .join("");
  state.seenParticipants = new Set(people.map((person) => person.id));
  elements.profileInitials.textContent = getInitials(state.name || "visitante");
  elements.participantGrid
    .querySelectorAll("[data-volume-peer]")
    .forEach((botao) =>
      botao.addEventListener("click", (evento) => {
        evento.stopPropagation();
        abrirPainelDeVolume(botao.dataset.volumePeer, botao);
      }),
    );
}

function updatePresence() {
  send({
    type: "presence",
    muted: state.muted,
    screenSharing: state.screenSharing,
    deafened: state.deafened,
  });
}

function updateControls() {
  elements.muteButton.classList.toggle("is-off", state.muted);
  elements.muteButton.title = state.muted
    ? "Ligar microfone"
    : "Desligar microfone";
  elements.muteButton.setAttribute("aria-label", elements.muteButton.title);
  elements.muteButton.setAttribute("aria-pressed", String(!state.muted));
  elements.deafenButton.classList.toggle("is-off", state.deafened);
  elements.deafenButton.title = state.deafened
    ? "Voltar a ouvir"
    : "Silenciar tudo";
  elements.deafenButton.setAttribute("aria-label", elements.deafenButton.title);
  elements.deafenButton.setAttribute("aria-pressed", String(state.deafened));
  elements.screenButton.classList.toggle("active", state.screenSharing);
  elements.screenButton.title = state.screenSharing
    ? "Parar compartilhamento"
    : "Compartilhar tela e áudio do sistema";
  elements.screenButton.setAttribute("aria-label", elements.screenButton.title);
  elements.screenButton.setAttribute(
    "aria-pressed",
    String(state.screenSharing),
  );
  elements.connectionStatus.textContent = state.deafened
    ? "Você não está ouvindo ninguém"
    : state.screenSharing
      ? "Tela e áudio compartilhados"
      : state.muted
        ? "Pronto para conversar"
        : "Você está na conversa";
  elements.connectionDetail.textContent = state.deafened
    ? "microfone e fones desligados"
    : state.screenSharing
      ? state.systemAudioStream?.getAudioTracks().length
        ? "tela e som do PC no ar"
        : "tela no ar, sem som do PC"
      : state.muted
        ? "microfone desligado"
        : "microfone ativo";
  renderParticipants();
}

Object.assign(globalThis, {
  renderParticipants,
  updatePresence,
  updateControls,
});
