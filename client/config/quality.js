// Configuração e limites de qualidade de mídia.
// As funções são expostas no runtime para manter o fluxo vanilla original.
const bandasPorAltura = { 0: 8e6, 1440: 8e6, 1080: 4.5e6, 720: 2e6 };
globalThis.bandasPorAltura = bandasPorAltura;
function lerQualidade() {
  const padrao = { altura: 1080, fps: 30, audio: 128000 };
  try {
    return {
      ...padrao,
      ...JSON.parse(localStorage.getItem("vertice-qualidade") || "{}"),
    };
  } catch {
    return padrao;
  }
}

function bandaMaxima() {
  const base = bandasPorAltura[state.qualidade.altura] ?? 4.5e6;
  // 60 fps custa quase o dobro de 30.
  return Math.round(base * (state.qualidade.fps >= 60 ? 1.6 : 1));
}

function restricoesDeVideo() {
  const restricoes = { frameRate: { max: state.qualidade.fps } };
  if (state.qualidade.altura) {
    restricoes.height = { max: state.qualidade.altura };
    restricoes.width = { max: Math.round((state.qualidade.altura * 16) / 9) };
  }
  return restricoes;
}

// O Opus nasce configurado para voz: mono e por volta de 32 kbps. Para música
// e vídeo isso soa abafado, então anunciamos estéreo e uma taxa maior na m-line
// do som da transmissão. Cada lado anuncia o que quer RECEBER; como os dois
// rodam este app, a melhora vale nos dois sentidos.

function ajustarSdpDoAudio(sdp) {
  const taxa = state.qualidade.audio;
  const partes = sdp.split("\r\nm=");
  let audios = 0;
  for (let i = 1; i < partes.length; i += 1) {
    if (!partes[i].startsWith("audio")) continue;
    audios += 1;
    if (audios !== 2) continue; // 1 é a voz; 2 é o som da transmissão
    const carga = partes[i].match(/a=rtpmap:(\d+) opus\/48000\/2/)?.[1];
    if (!carga) continue;
    const parametros = `stereo=1;sprop-stereo=1;useinbandfec=1;maxaveragebitrate=${taxa}`;
    const fmtp = new RegExp(`a=fmtp:${carga} ([^\\r\\n]*)`);
    partes[i] = fmtp.test(partes[i])
      ? partes[i].replace(fmtp, `a=fmtp:${carga} $1;${parametros}`)
      : partes[i].replace(
          new RegExp(`(a=rtpmap:${carga} opus/48000/2\\r\\n)`),
          `$1a=fmtp:${carga} ${parametros}\r\n`,
        );
  }
  return partes.join("\r\nm=");
}

// O limite de banda vive no sender, então vale por conexão e precisa ser
// reaplicado a cada participante novo.

async function aplicarQualidadeDeEnvio(connection) {
  const conexoes = connection
    ? [connection]
    : [...state.peers.values()].map((peer) => peer.connection);
  for (const conexao of conexoes) {
    if (!conexao) continue;
    const senderDeVideo = conexao
      .getSenders()
      .find((item) => item.track?.kind === "video");
    const audios = transceiversOfKind(conexao, "audio");
    const senderDoSom = audios[1]?.sender;
    const ajustes = [
      [
        senderDeVideo,
        { maxBitrate: bandaMaxima(), maxFramerate: state.qualidade.fps },
      ],
      [senderDoSom, { maxBitrate: state.qualidade.audio }],
    ];
    for (const [sender, valores] of ajustes) {
      if (!sender) continue;
      try {
        const parametros = sender.getParameters();
        parametros.encodings = parametros.encodings?.length
          ? parametros.encodings
          : [{}];
        Object.assign(parametros.encodings[0], valores);
        await sender.setParameters(parametros);
      } catch (error) {
        console.warn("Não apliquei o limite de qualidade:", error);
      }
    }
  }
}

Object.assign(globalThis, {
  lerQualidade,
  bandaMaxima,
  restricoesDeVideo,
  ajustarSdpDoAudio,
  aplicarQualidadeDeEnvio,
});
