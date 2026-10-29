// The Opus is configured for voice: mono and around 32 kbps. For music and
// video this sounds stuffy. We announce stereo and a higher rate — each side
// announces what it wants to RECEIVE, and as both sides run this app, the improvement is
// worth it in both directions.
//
// The parameters go to ALL audio m-lines, and not just the transmission one.
// Voice and broadcast share payload 111 within the same group BUNDLE, and
// there the browser requires that the same payload has exactly the same
// parameters on all m-lines. Diverging brings down trading with
// "codec collision for payload_type" and the audio is chopped up on both channels.
// Bandwidth fine limiting per track continues to be done with setParameters.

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
      : // The rtpmap can be the last line of the section (this is precisely the case without
        // fmtp), so the break that comes after it is optional.
        parte.replace(
          new RegExp(`(a=rtpmap:${carga} opus/48000/2)(\\r\\n|$)`),
          `$1\r\na=fmtp:${carga} ${parametros}$2`,
        );
  }
  return partes.join(SEPARADOR);
}
