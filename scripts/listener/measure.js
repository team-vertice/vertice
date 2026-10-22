// O que o segundo participante recebe, medido no cliente dele.
//
// Com SFU não existe conexão por pessoa: o que chega são trilhas rotuladas pelo
// servidor de mídia. Por isso aqui se mede o que o app realmente tem em mãos —
// as trilhas, o grafo de áudio e o que está na tela — e não o interior de uma
// RTCPeerConnection, que não existe mais.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (condicao, tentativas = 80) => {
    for (let i = 0; i < tentativas; i += 1) {
      if (condicao()) return true;
      await wait(250);
    }
    return false;
  };
  const passos = [];

  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    if (!(await esperar(() => state.authenticated))) return { passos, erro: "não autenticou" };
    passos.push("autenticou");

    await esperar(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    if (!(await esperar(() => state.room))) return { passos, erro: "não entrou na sala" };
    passos.push("entrou na sala");

    if (!(await esperar(() => state.peers.size > 0, 120)))
      return { passos, erro: "ninguém mais na sala" };
    // O ouvinte abre o microfone: com SFU, microfone fechado não produz trilha
    // nenhuma, e sem ela o outro lado não teria canal de voz para controlar.
    // (Na malha antiga sobrava uma trilha silenciosa, e os testes contavam com
    // esse artefato.)
    const audioOnly = new URLSearchParams(location.search).has("audio-only");
    if (!audioOnly) await acoes.falarTom(660, 0.2);
    // E publica um tom como som do sistema: dá ao outro lado um canal de
    // transmissão de verdade para os controles agirem sobre. No navegador não
    // há captura de sistema, então o tom faz esse papel.
    if (!audioOnly) await acoes.transmitirTomComoSistema(520, 0.25);

    const peer = [...state.peers.values()][0];

    // `peer.trilhas` só diz quais canais foram negociados: ele aparece já com a
    // oferta local, antes de qualquer mídia chegar. Esperar por ele fazia a
    // medição sair antes da conexão subir, e o relatório dizia "nada recebido"
    // com o som já tocando. Quem prova que o outro lado está mandando algo é o
    // fluxo remoto do app.
    const trilhasDoFluxo = () => peer?.remoteStream?.getTracks() ?? [];
    await esperar(
      () =>
        peer?.connection?.connectionState === "connected" &&
        trilhasDoFluxo().some((track) => track.kind === "audio"),
      120,
    );
    // A tela chega um instante depois do áudio.
    await esperar(
      () => trilhasDoFluxo().some((track) => track.kind === "video"),
      40,
    );

    const remoto = peer?.remoteStream ?? null;
    const canaisDeAudio =
      peer?.connection
        ?.getTransceivers()
        .filter((item) => item.receiver.track?.kind === "audio") ?? [];
    const somDaTela = canaisDeAudio[1]?.receiver.track ?? null;

    const out = {
      passos,
      peers: state.peers.size,
      nomeDoPeer: peer?.name ?? null,
      conexao: peer?.connection?.connectionState ?? null,
      tracksRecebidas: remoto ? remoto.getTracks().map((t) => t.kind) : [],
      trilhasRecebidas: [...(peer?.trilhas ?? [])].sort(),
      parametros: canaisDeAudio.map((item) => ({
        tipo: item.receiver.track.kind,
        estado: item.receiver.track.readyState,
        mid: item.mid,
      })),
      painelDeVideo: Boolean(document.querySelector(".remote-media-card")),
    };

    // A medição do som é feita no próprio grafo do app, depois dos ganhos: é o
    // que a pessoa de fato ouviria.
    const ctx = playback.context;
    await ctx.resume();
    const medidor = ctx.createAnalyser();
    medidor.fftSize = 8192;
    playback.master.connect(medidor);
    const onda = new Float32Array(medidor.fftSize);
    const espectro = new Float32Array(medidor.frequencyBinCount);
    const resolucao = ctx.sampleRate / medidor.fftSize;
    const centroSistema = Math.round(440 / resolucao);
    let pico = 0;
    let somDoSistema = -Infinity;
    for (let i = 0; i < 60; i += 1) {
      await wait(50);
      medidor.getFloatTimeDomainData(onda);
      for (const v of onda) pico = Math.max(pico, Math.abs(v));
      medidor.getFloatFrequencyData(espectro);
      for (let bin = centroSistema - 2; bin <= centroSistema + 2; bin += 1)
        somDoSistema = Math.max(somDoSistema, espectro[bin]);
    }
    out.canaisMedidos = [...playback.saidas.keys()].map((k) => k.split(":")[1]).sort();
    out.picoRecebido = Number(pico.toFixed(4));
    out.somDoSistema_dB = Number(somDoSistema.toFixed(1));
    out.ouviuOAnfitriao = audioOnly ? somDoSistema > -55 : pico > 0.01;

    // A transmissão pode demorar a renderizar: espera o cartão antes de medir.
    await esperar(() => document.querySelector(".remote-media-card"), 40);
    const videoRecebido = remoto?.getVideoTracks()[0];
    out.diagnosticoDoVideo = {
      cartao: Boolean(document.querySelector(".remote-media-card")),
      trackMuda: videoRecebido?.muted,
      trackViva: videoRecebido?.readyState,
      peerCompartilhando: peer?.screenSharing,
    };

    // Estéreo e taxa são parâmetros do codec negociado, não mais remendo de SDP.
    const configuracaoSomDaTela = somDaTela?.getSettings();
    out.audioDaTransmissao = {
      chegou: Boolean(somDaTela && somDaTela.readyState === "live"),
      estereo: configuracaoSomDaTela?.channelCount === 2,
      taxa: configuracaoSomDaTela?.sampleRate
        ? String(configuracaoSomDaTela.sampleRate)
        : null,
    };

    // O áudio remoto tem que sair SÓ pelo grafo: um <video> com som tocaria a
    // mesma coisa de novo, por fora dos controles de volume.
    out.videoSemSomProprio = [
      ...document.querySelectorAll(".remote-media-card video"),
    ].every((video) => video.muted === true);

    // Modos de visualização, medidos pelo espaço que cada um dá ao vídeo.
    out.modos = {};
    for (const modo of ["grade", "destaque", "transmissao"]) {
      ui.clicar(`modo-${modo}`);
      await wait(500);
      const cartao = document.querySelector(".remote-media-card");
      const grade = ui.elemento("grade-de-participantes");
      out.modos[modo] = {
        ativo: state.modo === modo,
        alturaDoVideo: cartao ? Math.round(cartao.getBoundingClientRect().height) : 0,
        alturaDosParticipantes: grade
          ? Math.round(grade.getBoundingClientRect().height)
          : 0,
        // A grade existe sempre; quem a esconde é o CSS, então o que vale é a
        // altura ocupada.
        participantesVisiveis: Boolean(
          grade && grade.getBoundingClientRect().height > 0,
        ),
      };
    }

    const transmitindo = state.transmissoes[0] || null;
    out.temTransmissao = state.transmissoes.length > 0;
    out.botaoTelaCheia = transmitindo ? ui.existe(`tela-cheia-${transmitindo}`) : false;
    out.botaoVolumeDaTransmissao = transmitindo
      ? ui.existe(`volume-${transmitindo}`)
      : false;

    // Deixa em destaque para a captura de tela.
    ui.clicar("modo-destaque");
    await wait(400);

    if (window.VERTICE_HOLD_MS) await wait(Number(window.VERTICE_HOLD_MS));
    return out;
  } catch (erro) {
    return { passos, erro: String(erro?.message || erro) };
  }
})();
