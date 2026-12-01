// Preparing the audio for an effect: never exceeds 10 s or 1 MB.
export const MAX_DURATION_S = 10;
export const MAX_SIZE = 1024 * 1024;

const SAMPLE_RATE = 24_000;

/**
 * 16-bit PCM, mono, inside a WAV container.
 */
function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (offset: number, value: string) =>
    [...value].forEach((character, index) =>
      data.setUint8(offset + index, character.charCodeAt(0)),
    );
  text(0, "RIFF");
  data.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); // PCM
  data.setUint16(22, 1, true); // mono
  data.setUint32(24, sampleRate, true);
  data.setUint32(28, sampleRate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  text(36, "data");
  data.setUint32(40, samples.length * 2, true);
  samples.forEach((value, index) => {
    const clamped = Math.max(-1, Math.min(1, value));
    data.setInt16(
      44 + index * 2,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true,
    );
  });
  return new Blob([data], { type: "audio/wav" });
}

/**
 * Image chosen as icon: cropped in the center and reduced to 64×64, to
 * fit into a few KB. Animations saw the first frame.
 */
export async function resizeImage(file: Blob): Promise<string> {
  const image = await createImageBitmap(file);
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  const crop = Math.min(image.width, image.height);
  context.drawImage(
    image,
    (image.width - crop) / 2,
    (image.height - crop) / 2,
    crop,
    crop,
    0,
    0,
    size,
    size,
  );
  image.close();
  const webp = canvas.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
}

/**
 * Shortest excerpt that still makes sense as an effect.
 */
export const MIN_CLIP_S = 0.2;

export interface Snippet {
  start: number;
  end: number;
}

/**
 * Output, the first 10 s (or the entire audio, if shorter).
 */
export const initialClip = (duration: number): Snippet => ({
  start: 0,
  end: Math.min(duration, MAX_DURATION_S),
});

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Drag the left handle: it never goes beyond 10 seconds of window or crosses to the right.
 */
export const moveStart = (value: number, end: number): Snippet => ({
  start: clamp(value, Math.max(0, end - MAX_DURATION_S), end - MIN_CLIP_S),
  end,
});

/**
 * Drag the right handle.
 */
export const moveEnd = (value: number, start: number, duration: number): Snippet => ({
  start,
  end: clamp(value, start + MIN_CLIP_S, Math.min(duration, start + MAX_DURATION_S)),
});

/**
 * Slides the entire window, maintaining its size.
 */
export function moveClip(clip: Snippet, delta: number, duration: number): Snippet {
  const size = clip.end - clip.start;
  const start = clamp(clip.start + delta, 0, duration - size);
  return { start, end: start + size };
}

export async function decodeAudio(audio: Blob): Promise<AudioBuffer> {
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(await audio.arrayBuffer());
  } finally {
    void context.close();
  }
}

/**
 * Height (0 to 1) of `count` audio slices, to draw the waveform.
 */
export function peaks(buffer: AudioBuffer, count: number): Float32Array {
  const result = new Float32Array(count);
  const step = buffer.length / count;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < count; i++) {
      const from = Math.floor(i * step);
      const to = Math.min(buffer.length, Math.max(from + 1, Math.floor((i + 1) * step)));
      let largest = result[i] ?? 0;
      for (let j = from; j < to; j++) largest = Math.max(largest, Math.abs(data[j] ?? 0));
      result[i] = largest;
    }
  }
  const top = result.reduce((max, value) => Math.max(max, value), 0) || 1;
  return result.map((value) => value / top);
}

/**
 * The chosen section, such as WAV mono (the rendering already resamples and mixes channels).
 */
export async function trimAudio(buffer: AudioBuffer, { start, end }: Snippet): Promise<Blob> {
  const duration = end - start;
  const offline = new OfflineAudioContext(1, Math.ceil(duration * SAMPLE_RATE), SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start(0, start, duration);
  const rendered = await offline.startRendering();
  return encodeWav(rendered.getChannelData(0), SAMPLE_RATE);
}

/**
 * Only play the part (outside the call graph: it is a preview). Returns "stop".
 */
export function playClip(buffer: AudioBuffer, { start, end }: Snippet, onEnd: () => void) {
  const context = new AudioContext();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    void context.close();
    onEnd();
  };
  source.onended = finish;
  source.start(0, start, end - start);
  return () => {
    try {
      source.stop();
    } catch {
      /*
       * had already stopped
       */
    }
    finish();
  };
}
