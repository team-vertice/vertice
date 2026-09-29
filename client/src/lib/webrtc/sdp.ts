// O Opus nasce configurado para voz: mono e por volta de 32 kbps. Para música e
// vídeo isso soa abafado. Anunciamos estéreo e uma taxa maior — cada lado
// anuncia o que quer RECEBER, e como os dois rodam este app, a melhora vale nos
// dois sentidos.
//
// Os parâmetros vão em TODAS as m-lines de áudio, e não só na da transmissão.
// Voz e transmissão compartilham o payload 111 dentro do mesmo grupo BUNDLE, e
// ali o navegador exige que um mesmo payload tenha exatamente os mesmos
// parâmetros em todas as m-lines. Divergir derruba a negociação com
// "codec collision for payload_type" e o áudio chega picotado nos dois canais.
// O limite fino de banda por trilha continua sendo feito com setParameters.

const SEPARADOR = "\r\nm=";

export function ajustarSdpDoAudio(sdp: string, taxaEmBits: number): string {
  const partes = sdp.split(SEPARADOR);

  for (let i = 1; i < partes.length; i += 1) {
    const parte = partes[i];
    if (!parte?.startsWith("audio")) continue;

    const carga = parte.match(/a=rtpmap:(\d+) opus\/48000\/2/)?.[1];
    if (!carga) continue;

    const parametros = `stereo=1;sprop-stereo=1;useinbandfec=1;maxaveragebitrate=${taxaEmBits}`;
    const fmtp = new RegExp(`a=fmtp:${carga} ([^\\r\\n]*)`);
    partes[i] = fmtp.test(parte)
      ? parte.replace(fmtp, `a=fmtp:${carga} $1;${parametros}`)
      : // O rtpmap pode ser a última linha da seção (é justamente o caso sem
        // fmtp), então a quebra que vem depois dele é opcional.
        parte.replace(
          new RegExp(`(a=rtpmap:${carga} opus/48000/2)(\\r\\n|$)`),
          `$1\r\na=fmtp:${carga} ${parametros}$2`,
        );
  }
  return partes.join(SEPARADOR);
}
