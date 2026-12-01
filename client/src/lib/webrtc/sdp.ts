// Opus is configured for voice: mono and around 32 kbps. For music and
// video this sounds stuffy. We announce stereo and a higher rate — each side
// announces what it wants to RECEIVE, and as both sides run this app, the improvement is
// worth it in both directions.
//
// The parameters go to ALL audio m-lines, and not just the transmission one.
// Voice and broadcast share payload 111 within the same BUNDLE, and
// there the browser requires that the same payload has exactly the same
// parameters on all m-lines. Diverging brings down negotiation with
// "codec collision for payload_type" and the audio is chopped up on both channels.
// Fine bandwidth limiting per track continues to be done with setParameters.

const SEPARATOR = "\r\nm=";

export function adjustAudioSdp(sdp: string, bitrate: number): string {
  const parts = sdp.split(SEPARATOR);

  for (let i = 1; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part?.startsWith("audio")) continue;

    const payload = part.match(/a=rtpmap:(\d+) opus\/48000\/2/)?.[1];
    if (!payload) continue;

    const parameters = `stereo=1;sprop-stereo=1;useinbandfec=1;maxaveragebitrate=${bitrate}`;
    const fmtp = new RegExp(`a=fmtp:${payload} ([^\\r\\n]*)`);
    parts[i] = fmtp.test(part)
      ? part.replace(fmtp, `a=fmtp:${payload} $1;${parameters}`)
      : // The rtpmap can be the last line of the section (this is precisely the case without
        // fmtp), so the break that comes after it is optional.
        part.replace(
          new RegExp(`(a=rtpmap:${payload} opus/48000/2)(\\r\\n|$)`),
          `$1\r\na=fmtp:${payload} ${parameters}$2`,
        );
  }
  return parts.join(SEPARATOR);
}
