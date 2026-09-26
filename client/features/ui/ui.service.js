// Comportamento de layout e controles visuais compartilhados.

function definirModoDeVisualizacao(modo, escolhaDoUsuario = true) {
  state.view = modo;
  if (escolhaDoUsuario) {
    state.viewEscolhidaPeloUsuario = true;
    try {
      localStorage.setItem("vertice-visualizacao", modo);
    } catch {
      /* sem persistência no modo privado */
    }
  }
  document.body.classList.remove(
    "view-grade",
    "view-destaque",
    "view-transmissao",
  );
  document.body.classList.add(`view-${modo}`);
  document
    .querySelectorAll(".view-button")
    .forEach((botao) =>
      botao.classList.toggle("active", botao.dataset.view === modo),
    );
}

function atualizarPalco() {
  const transmissoes = elements.remoteMediaGrid.children.length;
  document.body.classList.toggle("tem-transmissao", transmissoes > 0);
  // Alguém começou a compartilhar e você ainda não escolheu um modo: o vídeo
  // ganha destaque sozinho, como no Discord.
  if (transmissoes && !state.viewEscolhidaPeloUsuario && state.view === "grade")
    definirModoDeVisualizacao("destaque", false);
  if (!transmissoes && state.view !== "grade")
    definirModoDeVisualizacao("grade", false);
}

async function alternarTelaCheia(card) {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await card.requestFullscreen();
  } catch (error) {
    showToast("Seu sistema não permitiu a tela cheia.");
    console.warn(error);
  }
}

// ---- seletor de fonte (apenas no app desktop) ----

Object.assign(globalThis, {
  definirModoDeVisualizacao,
  atualizarPalco,
  alternarTelaCheia,
});
