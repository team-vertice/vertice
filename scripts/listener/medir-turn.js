// Prova que o TURN serve para o que o app precisa: pede ao WebRTC que use
// SOMENTE retransmissão e confere se candidatos "relay" aparecem.
//
// Um coturn que sobe sem erro ainda pode não relayar nada — credencial errada,
// porta fechada, endereço externo errado. Só o candidato relay prova.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "prova-turn");
    ui.clicar("botao-visitante");
    await esperar(() => state.authenticated);

    const servidores = await new Promise((resolve) => {
      const tentar = () => {
        const lista = window.__iceConfig;
        if (lista) return resolve(lista);
        setTimeout(tentar, 200);
      };
      tentar();
    });

    const conexao = new RTCPeerConnection({
      iceServers: servidores,
      iceTransportPolicy: "relay",
    });
    const candidatos = [];
    const erros = [];
    conexao.onicecandidate = (e) => {
      if (e.candidate?.candidate) candidatos.push(e.candidate.candidate);
    };
    conexao.onicecandidateerror = (e) =>
      erros.push(`${e.errorCode} ${e.errorText} (${e.url})`);
    conexao.addTransceiver("audio", { direction: "recvonly" });
    await conexao.setLocalDescription(await conexao.createOffer());
    await esperar(() => conexao.iceGatheringState === "complete", 40);
    conexao.close();

    const relays = candidatos.filter((c) => c.includes(" typ relay"));
    return {
      servidoresRecebidos: servidores.map((s) => s.urls),
      temTurnNaConfiguracao: servidores.some((s) =>
        String(s.urls).includes("turn"),
      ),
      candidatos: candidatos.length,
      relays: relays.length,
      exemploDeRelay: relays[0] ? relays[0].slice(0, 90) : null,
      erros: erros.slice(0, 3),
    };
  } catch (erro) {
    return { erro: String(erro?.message || erro) };
  }
})();
