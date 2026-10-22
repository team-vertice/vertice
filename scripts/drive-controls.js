// Exercita os controles locais com um participante de verdade na sala.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const r = {};
  const esperar = async (condicao, tentativas = 60) => {
    for (let i = 0; i < tentativas; i += 1) {
      if (condicao()) return true;
      await wait(250);
    }
    return false;
  };
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  if (!(await esperar(() => state.authenticated)))
    return { erro: "não autenticou" };
  if (!(await esperar(() => ui.elemento("sala-PATIO"))))
    return { erro: "sala não apareceu" };
  ui.clicar("sala-PATIO");
  if (!(await esperar(() => state.room))) return { erro: "não entrou na sala" };

  // compartilha tela + som do PC, para existir a track de transmissão
  ui.clicar("botao-tela");
  for (let i = 0; i < 60 && !document.querySelector(".share-source"); i += 1)
    await wait(250);
  if (!document.querySelector(".share-source"))
    return { ...r, erro: "seletor não listou fontes" };
  document.querySelector(".share-source").click();
  await wait(300);
  ui.marcar("com-audio", true);
  // qualidade escolhida antes de compartilhar
  ui.definir("resolucao", 720);
  ui.definir("taxa-de-quadros", 15);
  ui.clicar("confirmar-compartilhamento");
  if (!(await esperar(() => state.screenSharing, 140)))
    return { ...r, erro: "não começou a compartilhar" };
  // As dimensões só aparecem quando os primeiros quadros saem.
  let video = {};
  for (let i = 0; i < 24; i += 1) {
    video = state.screenStream?.getVideoTracks()[0]?.getSettings() || {};
    if (video.height) break;
    await wait(250);
  }
  r.qualidade = {
    escolhida: state.qualidade,
    alturaDaTrack: video.height,
    fpsDaTrack: video.frameRate,
    persistida: JSON.parse(localStorage.getItem("vertice-qualidade") || "{}"),
  };

  // espera o outro participante conectar e mandar as tracks
  if (!(await esperar(() => playback.saidas.size, 120)))
    return { ...r, erro: "nenhum participante conectou" };
  await wait(1500);
  const peer = [...state.peers.values()][0];
  r.peerConectado = Boolean(peer);
  if (!peer) return r;
  // Acompanha se o participante some no meio do caminho.
  window.__linhaDoTempo = [];
  setInterval(
    () =>
      window.__linhaDoTempo.push(
        `${Math.round(performance.now() / 1000)}s:${state.peers.size}`,
      ),
    2000,
  );
  // Com SFU o limite é aplicado uma vez, no envio ao servidor — não mais por
  // participante. É no produtor que ele aparece.
  for (let i = 0; i < 20; i += 1) {
    r.qualidade.bandaMaxima =
      trilhasEnviadas().find((t) => t.tipo === "tela")?.maxBitrate ?? null;
    if (r.qualidade.bandaMaxima) break;
    await wait(250);
  }
  // A taxa do som da transmissão é aplicada no envio ao SFU; o consumidor não a
  // reporta de volta, então é aqui que ela se verifica.
  r.taxaEnviadaDoSom =
    trilhasEnviadas().find((t) => t.tipo === "somDaTela")?.maxBitrate ?? null;
  r.canaisDeAudio = [...playback.saidas.keys()].map((k) => k.split(":")[1]).sort();

  // ---- meu microfone (config separada) ----
  ui.clicar("botao-ajustes-de-audio");
  await wait(200);
  r.painelDeAudioAbriu = ui.existe("painel-de-audio");
  ui.clicar("botao-microfone");
  for (let i = 0; i < 40 && state.muted; i += 1) await wait(100);
  r.microfoneLigado = !state.muted;
  ui.definir("ganho-do-microfone", 150);
  await wait(200);
  r.ganhoDoMicrofone = state.microfone.ganho;
  ui.marcar("cancelamento-de-ruido", false);
  // A troca pode exigir recapturar o microfone, que demora bem mais que um
  // tempo fixo; espera a track refletir a escolha.
  await esperar(
    () =>
      state.micSource?.getAudioTracks()[0]?.getSettings()?.noiseSuppression ===
      false,
    40,
  );
  r.cancelamentoDeRuido = state.micPrefs.noiseSuppression;
  const naTrack = () => state.micSource?.getAudioTracks()[0]?.getSettings() ?? {};
  r.ruidoNaTrack = naTrack().noiseSuppression;

  // Eco e ganho automático seguem o mesmo caminho: o que vale é o que o
  // navegador aplicou na captura, não o que a interface marcou.
  ui.marcar("cancelamento-de-eco", false);
  await esperar(() => naTrack().echoCancellation === false, 40);
  r.cancelamentoDeEco = state.micPrefs.echoCancellation;
  r.ecoNaTrack = naTrack().echoCancellation;

  ui.marcar("ganho-automatico", false);
  await esperar(() => naTrack().autoGainControl === false, 40);
  r.ganhoAutomatico = state.micPrefs.autoGainControl;
  r.automaticoNaTrack = naTrack().autoGainControl;

  // E voltam a valer quando religados.
  ui.marcar("cancelamento-de-eco", true);
  await esperar(() => naTrack().echoCancellation === true, 40);
  r.ecoReligado = naTrack().echoCancellation;

  // ---- volume geral ----
  ui.definir("volume-geral", 50);
  await wait(150);
  r.volumeGeral = playback.master?.gain.value ?? null;

  // ---- fone: cala as vozes e fecha o microfone ----
  // O volume geral continua de pé de propósito: os avisos do próprio app ainda
  // precisam ser ouvidos (é assim que a pessoa sabe que ficou surda).
  ui.clicar("botao-surdez");
  await wait(700);
  r.surdo = {
    ganhoDasVozes: playback.vozes?.gain.value,
    ganhoGeral: playback.master?.gain.value,
    microfoneMudo: state.muted,
  };
  ui.clicar("botao-surdez");
  await wait(900);
  r.voltouDaSurdez = {
    ganhoDasVozes: playback.vozes?.gain.value,
    microfoneVoltou: !state.muted,
  };

  // ---- volume por participante ----
  r.diagnostico = {
    peers: state.peers.size,
    linhaDoTempo: window.__linhaDoTempo,
    cartoes: document.querySelectorAll(".participant").length,
  };
  r.botaoDeVolumeExiste = ui.existe(`abrir-volume-${peer.id}`);
  ui.clicar(`abrir-volume-${peer.id}`);
  await wait(300);
  r.painelDeVolumeAbriu = ui.existe("painel-de-volume");
  r.sliderDeTransmissaoVisivel = ui.existe("volume-transmissao");
  ui.definir("volume-voz", 0);
  ui.definir("volume-transmissao", 150);
  await wait(300);
  r.ganhoDaVoz = playback.saidas.get(`${peer.id}:voz`)?.ganho?.gain.value ?? null;
  r.ganhoDaTransmissao =
    playback.saidas.get(`${peer.id}:transmissao`)?.ganho?.gain.value ?? null;
  ui.marcar("silenciar-participante", true);
  await wait(200);
  r.silenciado = {
    voz: playback.saidas.get(`${peer.id}:voz`)?.ganho?.gain.value,
    persistido: JSON.parse(localStorage.getItem("vertice-volumes"))[peer.name]
      ?.silenciado,
  };
  ui.marcar("silenciar-participante", false);
  ui.definir("volume-voz", 100);
  await wait(200);

  // ---- modos de visualização ----
  r.temTransmissao = state.transmissoes.length > 0;
  const modos = {};
  for (const modo of ["grade", "destaque", "transmissao"]) {
    ui.clicar(`modo-${modo}`);
    await wait(400);
    const card = document.querySelector(".remote-media-card");
    modos[modo] = {
      ativo: state.modo === modo,
      alturaDoVideo: card ? Math.round(card.getBoundingClientRect().height) : 0,
      participantesVisiveis:
        (ui.elemento("grade-de-participantes")?.getBoundingClientRect().height ??
          0) > 0,
    };
  }
  r.modos = modos;

  // ---- prévia do próprio compartilhamento ----
  // A janela de teste não tem foco do sistema, então a prévia deve nascer
  // pausada; o evento de foco cobre o outro lado do comportamento.
  r.previa = { existe: ui.existe("previa-local"), pausadaSemFoco: ui.existe("previa-pausada") };
  window.dispatchEvent(new Event("focus"));
  await esperar(() => !ui.existe("previa-pausada"), 20);
  const videoDaPrevia = ui.elemento("previa-local")?.querySelector("video");
  for (let i = 0; i < 20 && !(videoDaPrevia?.videoWidth > 0); i += 1) await wait(250);
  r.previa.comFoco = {
    temImagem: (videoDaPrevia?.videoWidth ?? 0) > 0,
    semSom: videoDaPrevia?.muted,
    aindaCompartilhando: state.screenSharing,
  };

  // deixa em destaque com o painel aberto para a captura de tela
  ui.clicar("modo-destaque");
  await wait(300);
  ui.clicar(`volume-${peer.id}`);
  await wait(400);
  return r;
})();
